/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3): one card's permissions, grants
 * and links, read from the adapter's share API on start and after every change. Changes are the
 * registry's share tools, link revocation the API's; a refusal stays as `error` until the next
 * action.
 */
import {
  type CardId,
  type JsonObject,
  messageOf,
  type Role,
  selectHomePath,
  selectNode,
  type ToolResult,
} from "@/core";
import type { EffectivePermissions, Grant, LinkToken, ShareApi } from "@/core/browser/shareClient";
import { callUi, type Controller, createController, follow, type ShellContext } from "./controller";
import {
  createdLinkUrl,
  createLinkArgs,
  principalArgs,
  principalName,
  roleLabel,
  shareRefusedText,
} from "./share";
import { fill, localDate, resultText } from "./strings";

/** How long "Link copied" shows. */
const COPIED_MS = 2000;

export interface GrantRow {
  readonly id: string;
  readonly role: Role;
  readonly name: string;
  /** "from <ancestor>" for an inherited grant, else null. */
  readonly inherited: string | null;
  /** The `workspace.share.grant` arguments naming the principal; null for a group. */
  readonly who: JsonObject | null;
  /** The caller may change it here: an own grant of the card. */
  readonly editable: boolean;
}

export interface ShareSnapshot {
  readonly title: string;
  readonly homePath: string;
  /** "Your role: …", once the permissions are read. */
  readonly roleLine: string | null;
  /** Whether the caller may share the card; null until the permissions are read. */
  readonly canShare: boolean | null;
  readonly grants: readonly GrantRow[];
  /** The active links, each with its line: its role and expiry. */
  readonly links: readonly { readonly id: string; readonly text: string }[];
  readonly error: string | null;
  /** The link just made, shown once, and whether it was copied. */
  readonly created: { readonly url: string; readonly copied: boolean } | null;
  /** "Link copied" shows, for 2 s after a copy. */
  readonly copied: boolean;
  /** The Add form. */
  readonly email: string;
  readonly newRole: Role;
  /** The Create link form. */
  readonly linkRole: LinkToken["role"];
  readonly expiry: string;
}

export interface ShareController extends Controller<ShareSnapshot> {
  readonly setEmail: (email: string) => void;
  readonly setNewRole: (role: Role) => void;
  /** `owner` is no link's role and changes nothing. */
  readonly setLinkRole: (role: Role) => void;
  readonly setExpiry: (date: string) => void;
  readonly addPerson: () => void;
  readonly setRole: (row: GrantRow, role: Role) => void;
  readonly removeGrant: (row: GrantRow) => void;
  readonly createLink: () => void;
  readonly revokeLink: (linkId: string) => void;
  readonly copyLink: () => void;
}

interface ShareOptions {
  readonly share: ShareApi;
  readonly cardId: CardId;
  /** Puts a text on the clipboard; false when it could not. */
  readonly copy: (text: string) => Promise<boolean>;
}

export function createShareController(
  shell: Pick<ShellContext, "store" | "registry" | "config">,
  { share, cardId, copy }: ShareOptions,
): ShareController {
  const { store, config } = shell;
  const { strings } = config;
  let permissions: EffectivePermissions | null = null;
  let grants: readonly Grant[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const canShare = () => (permissions ? permissions.actions.share === true : null);
  const rowOf = ({ id, role, principal, inheritedFrom }: Grant): GrantRow => {
    const { tree } = store.getState();
    return {
      id,
      role,
      name: principalName(principal),
      inherited:
        inheritedFrom === undefined
          ? null
          : fill(strings.shareInherited, {
              title: selectNode(tree, inheritedFrom)?.title ?? inheritedFrom,
            }),
      who: principalArgs(principal),
      editable: canShare() === true && inheritedFrom === undefined,
    };
  };
  const linkText = ({ role, expiresAt }: LinkToken) =>
    `${roleLabel(strings, role)} · ${
      expiresAt
        ? fill(strings.shareExpiresOn, { date: localDate(expiresAt) })
        : strings.shareNoExpiry
    }`;
  /** What reads the tree: the texts naming cards. */
  const named = (): Pick<ShareSnapshot, "title" | "homePath" | "grants"> => {
    const { tree } = store.getState();
    return {
      title: fill(strings.shareTitle, { title: selectNode(tree, cardId)?.title ?? "" }),
      homePath: selectHomePath(tree, cardId),
      grants: grants.map(rowOf),
    };
  };

  const { controller, state } = createController<ShareSnapshot>(
    {
      ...named(),
      roleLine: null,
      canShare: null,
      links: [],
      error: null,
      created: null,
      copied: false,
      email: "",
      newRole: "viewer",
      linkRole: "viewer",
      expiry: "",
    },
    () => {
      void reload();
      return [
        follow(
          store,
          (now) => now.tree,
          () => patch(named()),
        ),
        () => {
          clearTimeout(timer);
          patch({ copied: false });
        },
      ];
    },
  );
  const patch = (next: Partial<ShareSnapshot>) => state.update((now) => ({ ...now, ...next }));

  const reload = async (): Promise<void> => {
    try {
      const [p, g, links] = await Promise.all([
        share.permissions(cardId),
        share.grants(cardId),
        share.links(cardId),
      ]);
      permissions = p;
      grants = g;
      patch({
        ...named(),
        roleLine: p.role
          ? fill(strings.shareYourRole, { role: roleLabel(strings, p.role) })
          : strings.shareNoRole,
        canShare: canShare(),
        links: links.map((link) => ({ id: link.id, text: linkText(link) })),
      });
    } catch (e) {
      patch({ error: fill(strings.shareLoadFailed, { reason: messageOf(e) }) });
    }
  };
  /** One share tool call; resolves to its result when it succeeded, else shows the refusal. */
  const run = async (tool: string, args: JsonObject): Promise<ToolResult | null> => {
    patch({ error: null });
    const result = await callUi(shell, tool, { cardId, ...args });
    if (result.isError) patch({ error: shareRefusedText(strings, result) });
    await reload();
    return result.isError ? null : result;
  };

  return {
    ...controller,
    setEmail: (email) => patch({ email }),
    setNewRole: (newRole) => patch({ newRole }),
    setLinkRole: (linkRole) => {
      if (linkRole !== "owner") patch({ linkRole });
    },
    setExpiry: (expiry) => patch({ expiry }),
    addPerson: () => {
      const { email, newRole } = state.get();
      const address = email.trim();
      if (!address) return;
      void run("workspace.share.grant", { email: address, role: newRole }).then((done) => {
        if (done) patch({ email: "" });
      });
    },
    setRole: ({ who }, role) => {
      if (who) void run("workspace.share.grant", { ...who, role });
    },
    removeGrant: ({ id }) => void run("workspace.share.revoke", { grantId: id }),
    createLink: () => {
      const { linkRole, expiry } = state.get();
      void run("workspace.share.createLink", createLinkArgs(linkRole, expiry)).then(
        async (done) => {
          const url = createdLinkUrl(done);
          if (url) patch({ created: { url, copied: await copy(url) } });
        },
      );
    },
    revokeLink: (linkId) => {
      patch({ error: null });
      void share
        .revokeLink(cardId, linkId)
        .catch((e: unknown) => {
          patch({ error: fill(strings.shareFailed, { reason: messageOf(e) }) });
        })
        .then(reload);
    },
    copyLink: () =>
      void callUi(shell, "workspace.share.copyLink", { cardId }).then((result) => {
        if (result.isError) {
          patch({ error: resultText(strings, result) ?? null });
          return;
        }
        clearTimeout(timer);
        patch({ copied: true });
        timer = setTimeout(() => patch({ copied: false }), COPIED_MS);
      }),
  };
}
