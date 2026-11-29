/**
 * Share tools (spec 06-persistence-sync §9.3, 07-commands §5; L4 only): `workspace.share.grant`,
 * `.revoke` and `.createLink`, made by the adapter's share API, and `ui.share.open`, the Share
 * dialog. They need the shell (the dialog) and an L4 backend, so the shell registers them while one
 * is active. A request the backend refuses is the refusal `refused` with the Problem `type` in
 * `problem` and its title as reason (clients branch on the type, spec 06-persistence-sync §5.1); a
 * network failure is `failed`.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import type { JsonObject } from "@/core/jsonSchema";
import type { CardId, Role } from "@/core/model";
import { refuse } from "@/core/refusal";
import { CARD_ID, cardExists, DESTRUCTIVE, MUTATING, READ_ONLY } from "@/core/tools/common";
import { viaBackend as shared } from "./backend";

/** Who a grant is for: an email address, or a backend user id. */
export type SharePrincipal =
  | { readonly kind: "email"; readonly email: string }
  | { readonly kind: "user"; readonly id: string };

/** What the share tools need from the shell: the dialog, and the adapter's share requests. */
export interface ShareToolHooks {
  readonly open: (cardId: CardId) => void;
  /** `POST …/grants` (upsert): the grant's id and role. */
  readonly grant: (
    cardId: CardId,
    principal: SharePrincipal,
    role: Role,
  ) => Promise<{ readonly id: string; readonly role: Role }>;
  readonly revoke: (cardId: CardId, grantId: string) => Promise<void>;
  /** `POST …/links`: the link's id, role, expiry and its `#/s/<token>` URL (shown once). */
  readonly createLink: (
    cardId: CardId,
    role: "viewer" | "editor",
    expiresAt: string | null,
  ) => Promise<{
    readonly id: string;
    readonly role: string;
    readonly url: string;
    readonly expiresAt: string | null;
  }>;
}

const ROLE = { type: "string", enum: ["viewer", "editor", "owner"] } as const;
const LINK_ROLE = { type: "string", enum: ["viewer", "editor"] } as const;
const ONE_PRINCIPAL = refuse("invalidArguments", "Give exactly one of email and userId", {
  details: "Give exactly one of email and userId",
});

/** Registers the tools; returns one function that unregisters them all. */
export function registerShareTools(
  registry: CommandRegistry,
  { open, grant, revoke, createLink }: ShareToolHooks,
): () => void {
  const offs = [
    registry.register({
      name: "ui.share.open",
      title: "Share…",
      description: "Opens a card's Share dialog: who has access, link access, copy link.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId }, { state }) => cardExists(state, cardId),
      handler: ({ cardId }) => {
        open(cardId);
        return null;
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.share.grant",
      title: "Share card",
      description:
        "Gives a person (email, or a backend userId) a role on a card and everything inside it; sets the role when they already have one there.",
      inputSchema: {
        type: "object",
        properties: {
          cardId: CARD_ID,
          email: { type: "string", format: "email", maxLength: 320 },
          userId: { type: "string", minLength: 1, maxLength: 200 },
          role: ROLE,
        },
        required: ["cardId", "role"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      canCall: ({ cardId, email, userId }, { state }) =>
        (email === undefined) === (userId === undefined)
          ? ONE_PRINCIPAL
          : cardExists(state, cardId),
      handler: async ({ cardId, email, userId, role }): Promise<JsonObject> => {
        const principal: SharePrincipal =
          email === undefined ? { kind: "user", id: userId ?? "" } : { kind: "email", email };
        const done = await shared(() => grant(cardId, principal, role));
        return { id: done.id, role: done.role };
      },
      _meta: { "chlorofil/operationId": "createGrant" },
    }),

    registry.register({
      name: "workspace.share.revoke",
      title: "Remove access",
      description: "Removes a grant held on this card (grantId from the Share dialog's list).",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, grantId: { type: "string", minLength: 1, maxLength: 200 } },
        required: ["cardId", "grantId"],
        additionalProperties: false,
      },
      annotations: DESTRUCTIVE,
      exposedTo: ["ui", "assistant"],
      canCall: ({ cardId }, { state }) => cardExists(state, cardId),
      handler: async ({ cardId, grantId }) => {
        await shared(() => revoke(cardId, grantId));
        return null;
      },
      _meta: { "chlorofil/operationId": "deleteGrant" },
    }),

    registry.register({
      name: "workspace.share.createLink",
      title: "Create share link",
      description:
        "Creates a link that gives whoever opens it a role (viewer or editor) on the card, optionally until expiresAt. Returns its URL, shown only once.",
      inputSchema: {
        type: "object",
        properties: {
          cardId: CARD_ID,
          role: LINK_ROLE,
          expiresAt: { type: "string", format: "date-time" },
        },
        required: ["cardId", "role"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      canCall: ({ cardId }, { state }) => cardExists(state, cardId),
      handler: async ({ cardId, role, expiresAt }): Promise<JsonObject> => {
        const link = await shared(() => createLink(cardId, role, expiresAt ?? null));
        return { id: link.id, role: link.role, url: link.url, expiresAt: link.expiresAt };
      },
      _meta: { "chlorofil/operationId": "createLinkToken" },
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
