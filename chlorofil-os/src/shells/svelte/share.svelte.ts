/**
 * The Svelte shell's Share dialog (spec 06-persistence-sync §9.3, L4), for `ShareDialog.svelte`,
 * as the React shell's: the card's permissions, grants and links read from the adapter's share
 * API on open and after every change; changes are the registry's share tools
 * (`workspace.share.grant`, `.revoke`, `.createLink`, `.copyLink`, caller `ui`), link revocation
 * the API's. A refusal shows inline in the shell's words (shell-common/share.ts) and the lists are
 * read again.
 */
import { onDestroy } from "svelte";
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
import { useFlash, useTree } from "./dialogs.svelte";
import type { SvelteShell } from "./shell";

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
  readonly title: string;
  readonly homePath: string;
  readonly permissions: EffectivePermissions | null;
  /** "Your role: …" / "No role", once the permissions are read. */
  readonly roleLine: string | null;
  readonly canShare: boolean;
  readonly grants: GrantRow[];
  readonly links: readonly LinkToken[];
  readonly error: string | null;
  readonly created: { readonly url: string; readonly copied: boolean } | null;
  email: string;
  newRole: Role;
  linkRole: LinkToken["role"];
  expiry: string;
  readonly copied: boolean;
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
  shell: SvelteShell,
  share: ShareApi,
  cardId: CardId,
): ShareDialogState {
  const { context } = shell;
  const { strings } = context.config;
  const tree = useTree(shell);
  let permissions = $state.raw<EffectivePermissions | null>(null);
  let grantList = $state.raw<readonly Grant[]>([]);
  let links = $state.raw<readonly LinkToken[]>([]);
  let error = $state<string | null>(null);
  let created = $state.raw<{ url: string; copied: boolean } | null>(null);
  let email = $state("");
  let newRole = $state<Role>("viewer");
  let linkRole = $state<LinkToken["role"]>("viewer");
  let expiry = $state("");
  const flash = useFlash(2000);
  let live = true;
  onDestroy(() => {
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
      permissions = p;
      grantList = g;
      links = l;
    } catch (e) {
      if (live) error = fill(strings.shareLoadFailed, { reason: messageOf(e) });
    }
  };
  void reload();
  const run = async (tool: string, args: JsonObject): Promise<ToolResult | null> => {
    error = null;
    const result = await callUi(context, tool, { cardId, ...args });
    if (result.isError && live) error = shareRefusedText(strings, result);
    await reload();
    return result.isError ? null : result;
  };
  const canShare = $derived.by(() => permissions?.actions.share === true);
  const titleOf = (id: CardId) => selectNode(tree.current, id)?.title ?? id;
  const rowOf = (grant: Grant): GrantRow => {
    const principal: Principal = grant.principal;
    const from = grant.inheritedFrom;
    return {
      grant,
      name: principalName(principal),
      inherited: from === undefined ? null : fill(strings.shareInherited, { title: titleOf(from) }),
      who: principalArgs(principal),
      editable: canShare && from === undefined,
    };
  };
  const title = $derived(
    fill(strings.shareTitle, { title: selectNode(tree.current, cardId)?.title ?? "" }),
  );
  const homePath = $derived(selectHomePath(tree.current, cardId));
  const roleLine = $derived.by(() => {
    const p = permissions;
    if (!p) return null;
    return p.role
      ? fill(strings.shareYourRole, { role: roleLabel(strings, p.role) })
      : strings.shareNoRole;
  });
  const grants = $derived(grantList.map(rowOf));
  return {
    get title() {
      return title;
    },
    get homePath() {
      return homePath;
    },
    get permissions() {
      return permissions;
    },
    get roleLine() {
      return roleLine;
    },
    get canShare() {
      return canShare;
    },
    get grants() {
      return grants;
    },
    get links() {
      return links;
    },
    get error() {
      return error;
    },
    get created() {
      return created;
    },
    get email() {
      return email;
    },
    set email(next) {
      email = next;
    },
    get newRole() {
      return newRole;
    },
    set newRole(next) {
      newRole = next;
    },
    get linkRole() {
      return linkRole;
    },
    set linkRole(next) {
      linkRole = next;
    },
    get expiry() {
      return expiry;
    },
    set expiry(next) {
      expiry = next;
    },
    get copied() {
      return flash.on;
    },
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
      const address = email.trim();
      if (!address) return;
      void run("workspace.share.grant", { email: address, role: newRole }).then((done) => {
        if (done) email = "";
      });
    },
    revokeLink: (linkId) => {
      error = null;
      void share
        .revokeLink(cardId, linkId)
        .catch((e: unknown) => {
          if (live) error = fill(strings.shareFailed, { reason: messageOf(e) });
        })
        .then(reload);
    },
    createLink: () =>
      void run("workspace.share.createLink", createLinkArgs(linkRole, expiry)).then(
        async (done) => {
          const url = createdLinkUrl(done);
          if (url) created = { url, copied: await copyText(url) };
        },
      ),
    copyLink: () =>
      void callUi(context, "workspace.share.copyLink", { cardId }).then((result) => {
        if (result.isError) error = resultText(strings, result) ?? null;
        else flash.flash();
      }),
  };
}
