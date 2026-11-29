/**
 * The Vue shell's Share dialog (spec 06-persistence-sync §9.3, L4), for `ShareDialog.vue`, as the
 * React shell's: the card's permissions, grants and links read from the adapter's share API on
 * open and after every change; changes are the registry's share tools (`workspace.share.grant`,
 * `.revoke`, `.createLink`, `.copyLink`, caller `ui`), link revocation the API's. A refusal shows
 * inline in the shell's words (shell-common/share.ts) and the lists are read again.
 */
import { computed, type ComputedRef, onScopeDispose, type Ref, ref, shallowRef } from "vue";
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
import type { VueShell } from "./shell";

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
  readonly title: ComputedRef<string>;
  readonly homePath: ComputedRef<string>;
  readonly permissions: Readonly<Ref<EffectivePermissions | null>>;
  /** "Your role: …" / "No role", once the permissions are read. */
  readonly roleLine: ComputedRef<string | null>;
  readonly canShare: ComputedRef<boolean>;
  readonly grants: ComputedRef<GrantRow[]>;
  readonly links: Readonly<Ref<readonly LinkToken[]>>;
  readonly error: Readonly<Ref<string | null>>;
  readonly created: Readonly<Ref<{ readonly url: string; readonly copied: boolean } | null>>;
  readonly email: Ref<string>;
  readonly newRole: Ref<Role>;
  readonly linkRole: Ref<LinkToken["role"]>;
  readonly expiry: Ref<string>;
  readonly copied: Readonly<Ref<boolean>>;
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
export function useShareDialog(shell: VueShell, share: ShareApi, cardId: CardId): ShareDialogState {
  const { context } = shell;
  const { strings } = context.config;
  const tree = useTree(shell);
  const permissions = shallowRef<EffectivePermissions | null>(null);
  const grantList = shallowRef<readonly Grant[]>([]);
  const links = shallowRef<readonly LinkToken[]>([]);
  const error = ref<string | null>(null);
  const created = shallowRef<{ url: string; copied: boolean } | null>(null);
  const email = ref("");
  const newRole = ref<Role>("viewer");
  const linkRole = ref<LinkToken["role"]>("viewer");
  const expiry = ref("");
  const { on: copied, flash } = useFlash(2000);
  let live = true;
  onScopeDispose(() => {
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
      permissions.value = p;
      grantList.value = g;
      links.value = l;
    } catch (e) {
      if (live) error.value = fill(strings.shareLoadFailed, { reason: messageOf(e) });
    }
  };
  void reload();

  /** One share tool call; resolves to its result when it succeeded, else shows the refusal. */
  const run = async (tool: string, args: JsonObject): Promise<ToolResult | null> => {
    error.value = null;
    const result = await callUi(context, tool, { cardId, ...args });
    if (result.isError && live) error.value = shareRefusedText(strings, result);
    await reload();
    return result.isError ? null : result;
  };

  const canShare = computed(() => permissions.value?.actions.share === true);
  const titleOf = (id: CardId) => selectNode(tree.value, id)?.title ?? id;
  const rowOf = (grant: Grant): GrantRow => {
    const principal: Principal = grant.principal;
    const from = grant.inheritedFrom;
    return {
      grant,
      name: principalName(principal),
      inherited: from === undefined ? null : fill(strings.shareInherited, { title: titleOf(from) }),
      who: principalArgs(principal),
      editable: canShare.value && from === undefined,
    };
  };

  return {
    title: computed(() =>
      fill(strings.shareTitle, { title: selectNode(tree.value, cardId)?.title ?? "" }),
    ),
    homePath: computed(() => selectHomePath(tree.value, cardId)),
    permissions,
    roleLine: computed(() => {
      const p = permissions.value;
      if (!p) return null;
      return p.role
        ? fill(strings.shareYourRole, { role: roleLabel(strings, p.role) })
        : strings.shareNoRole;
    }),
    canShare,
    grants: computed(() => grantList.value.map(rowOf)),
    links,
    error,
    created,
    email,
    newRole,
    linkRole,
    expiry,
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
      const address = email.value.trim();
      if (!address) return;
      void run("workspace.share.grant", { email: address, role: newRole.value }).then((done) => {
        if (done) email.value = "";
      });
    },
    revokeLink: (linkId) => {
      error.value = null;
      void share
        .revokeLink(cardId, linkId)
        .catch((e: unknown) => {
          if (live) error.value = fill(strings.shareFailed, { reason: messageOf(e) });
        })
        .then(reload);
    },
    createLink: () =>
      void run("workspace.share.createLink", createLinkArgs(linkRole.value, expiry.value)).then(
        async (done) => {
          const url = createdLinkUrl(done);
          if (url) created.value = { url, copied: await copyText(url) };
        },
      ),
    copyLink: () =>
      void callUi(context, "workspace.share.copyLink", { cardId }).then((result) => {
        if (result.isError) error.value = resultText(strings, result) ?? null;
        else flash();
      }),
  };
}
