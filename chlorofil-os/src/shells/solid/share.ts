/**
 * The Solid shell's Share dialog (spec 06-persistence-sync §9.3, L4), for `ShareDialog.tsx`, as
 * the Vue and React shells': the card's permissions, grants and links read from the adapter's
 * share API on open and after every change; changes are the registry's share tools
 * (`workspace.share.grant`, `.revoke`, `.createLink`, `.copyLink`, caller `ui`), link revocation
 * the API's. A refusal shows inline in the shell's words (shell-common/share.ts) and the lists are
 * read again.
 */
import { type Accessor, createMemo, createSignal, onCleanup, type Setter } from "solid-js";
import {
  type CardId,
  type JsonObject,
  messageOf,
  type Role,
  selectHomePath,
  selectNode,
  type ToolResult,
} from "@/core";
import { copyText } from "@/core/browser/history";
import type {
  EffectivePermissions,
  Grant,
  LinkToken,
  Principal,
  ShareApi,
} from "@/core/browser/shareClient";
import { callUi } from "@/shell-common/controller";
import {
  createdLinkUrl,
  createLinkArgs,
  principalArgs,
  principalName,
  roleLabel,
  shareRefusedText,
} from "@/shell-common/share";
import { fill, localDate, resultText } from "@/shell-common/strings";
import { useFlash, useTree } from "./dialogs";
import type { SolidShell } from "./shell";

/** A grant row: who, from which ancestor, whether it can be changed here. */
export interface GrantRow {
  readonly grant: Grant;
  readonly name: string;
  /** "from <ancestor>" for an inherited grant, else null. */
  readonly inherited: string | null;
  /** The `workspace.share.grant` arguments naming the principal; null for a group. */
  readonly who: JsonObject | null;
  readonly editable: boolean;
}

/** The Share dialog's state and actions. */
export interface ShareDialogState {
  readonly title: Accessor<string>;
  readonly homePath: Accessor<string>;
  readonly permissions: Accessor<EffectivePermissions | null>;
  /** "Your role: …" / "No role", once the permissions are read. */
  readonly roleLine: Accessor<string | null>;
  readonly canShare: Accessor<boolean>;
  readonly grants: Accessor<GrantRow[]>;
  readonly links: Accessor<readonly LinkToken[]>;
  readonly error: Accessor<string | null>;
  readonly created: Accessor<{ readonly url: string; readonly copied: boolean } | null>;
  readonly email: Accessor<string>;
  readonly setEmail: Setter<string>;
  readonly newRole: Accessor<Role>;
  readonly setNewRole: Setter<Role>;
  readonly linkRole: Accessor<LinkToken["role"]>;
  readonly setLinkRole: Setter<LinkToken["role"]>;
  readonly expiry: Accessor<string>;
  readonly setExpiry: Setter<string>;
  readonly copied: Accessor<boolean>;
  /** A link's line: its role and expiry. */
  readonly linkText: (link: LinkToken) => string;
  readonly setRole: (row: GrantRow, role: Role) => void;
  readonly removeGrant: (row: GrantRow) => void;
  readonly addPerson: () => void;
  readonly revokeLink: (linkId: string) => void;
  readonly createLink: () => void;
  readonly copyLink: () => void;
}

/** The Share dialog of card `cardId` over `share`. */
export function useShareDialog(
  shell: SolidShell,
  share: ShareApi,
  cardId: CardId,
): ShareDialogState {
  const { context } = shell;
  const { strings } = context.config;
  const tree = useTree(shell);
  const [permissions, setPermissions] = createSignal<EffectivePermissions | null>(null);
  const [grantList, setGrantList] = createSignal<readonly Grant[]>([]);
  const [links, setLinks] = createSignal<readonly LinkToken[]>([]);
  const [error, setError] = createSignal<string | null>(null);
  const [created, setCreated] = createSignal<{ url: string; copied: boolean } | null>(null);
  const [email, setEmail] = createSignal("");
  const [newRole, setNewRole] = createSignal<Role>("viewer");
  const [linkRole, setLinkRole] = createSignal<LinkToken["role"]>("viewer");
  const [expiry, setExpiry] = createSignal("");
  const { on: copied, flash } = useFlash(2000);
  let live = true;
  onCleanup(() => {
    live = false;
  });

  const reload = async () => {
    try {
      const [p, g, l] = await Promise.all([
        share.permissions(cardId),
        share.grants(cardId),
        share.links(cardId),
      ]);
      if (!live) return;
      setPermissions(p);
      setGrantList(g);
      setLinks(l);
    } catch (e) {
      if (live) setError(fill(strings.shareLoadFailed, { reason: messageOf(e) }));
    }
  };
  void reload();

  /** One share tool call; resolves to its result when it succeeded, else shows the refusal. */
  const run = async (tool: string, args: JsonObject): Promise<ToolResult | null> => {
    setError(null);
    const result = await callUi(context, tool, { cardId, ...args });
    if (result.isError && live) setError(shareRefusedText(strings, result));
    await reload();
    return result.isError ? null : result;
  };

  const canShare = createMemo(() => permissions()?.actions.share === true);
  const titleOf = (id: CardId) => selectNode(tree(), id)?.title ?? id;
  const rowOf = (grant: Grant): GrantRow => {
    const principal: Principal = grant.principal;
    const from = grant.inheritedFrom;
    return {
      grant,
      name: principalName(principal),
      inherited: from === undefined ? null : fill(strings.shareInherited, { title: titleOf(from) }),
      who: principalArgs(principal),
      editable: canShare() && from === undefined,
    };
  };

  return {
    title: createMemo(() =>
      fill(strings.shareTitle, { title: selectNode(tree(), cardId)?.title ?? "" }),
    ),
    homePath: createMemo(() => selectHomePath(tree(), cardId)),
    permissions,
    roleLine: createMemo(() => {
      const p = permissions();
      if (!p) return null;
      return p.role
        ? fill(strings.shareYourRole, { role: roleLabel(strings, p.role) })
        : strings.shareNoRole;
    }),
    canShare,
    grants: createMemo(() => grantList().map(rowOf)),
    links,
    error,
    created,
    email,
    setEmail,
    newRole,
    setNewRole,
    linkRole,
    setLinkRole,
    expiry,
    setExpiry,
    copied,
    linkText: (link) =>
      `${roleLabel(strings, link.role)} · ${
        link.expiresAt
          ? fill(strings.shareExpiresOn, { date: localDate(link.expiresAt) })
          : strings.shareNoExpiry
      }`,
    setRole: (row, role) => {
      if (row.who) void run("workspace.share.grant", { ...row.who, role });
    },
    removeGrant: (row) => void run("workspace.share.revoke", { grantId: row.grant.id }),
    addPerson: () => {
      const address = email().trim();
      if (!address) return;
      void run("workspace.share.grant", { email: address, role: newRole() }).then((done) => {
        if (done) setEmail("");
      });
    },
    revokeLink: (linkId) => {
      setError(null);
      void share
        .revokeLink(cardId, linkId)
        .catch((e: unknown) => {
          if (live) setError(fill(strings.shareFailed, { reason: messageOf(e) }));
        })
        .then(reload);
    },
    createLink: () =>
      void run("workspace.share.createLink", createLinkArgs(linkRole(), expiry())).then(
        async (done) => {
          const url = createdLinkUrl(done);
          if (url) setCreated({ url, copied: await copyText(url) });
        },
      ),
    copyLink: () =>
      void callUi(context, "workspace.share.copyLink", { cardId }).then((result) => {
        if (result.isError) setError(resultText(strings, result) ?? null);
        else flash();
      }),
  };
}
