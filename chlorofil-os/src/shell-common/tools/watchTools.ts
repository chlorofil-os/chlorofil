/**
 * `workspace.watch` (plan decisions 103, 110; spec 07-commands §5): the signed-in user follows a
 * card, or with `subtree` the card and everything under it, and the backend notifies them of other
 * people's changes (`card.changed`, `card.deleted`) through the notification fan-out. Registered by
 * every boot; without a backend with feature `notifications` `canCall` refuses `refused` (Problem
 * `not-implemented`), which also leaves the shells' Watch items out. A request the backend refuses
 * is `refused` with its Problem `type` (shell-common/tools/backend.ts).
 */
import type { CommandRegistry } from "@/core/commandTypes";
import type { JsonObject } from "@/core/jsonSchema";
import type { WatchesApi } from "@/core/browser/services";
import { watchOf } from "@/core/notifications";
import { refuse } from "@/core/refusal";
import { ToolError } from "@/core/toolResults";
import { CARD_ID, cardExists, IDEMPOTENT } from "@/core/tools/common";
import { viaBackend } from "./backend";

/** What the tool needs from the backend (core/browser/services.ts). */
export interface WatchToolHooks {
  /** Feature `notifications` is on. */
  readonly available: () => boolean;
  readonly watches: WatchesApi;
}

/** `structuredContent` of `workspace.watch`. */
export const WATCH_OUTPUT = {
  type: "object",
  properties: {
    watching: { type: "boolean" },
    subtree: { type: "boolean" },
    id: { type: "string" },
  },
  required: ["watching", "subtree"],
} as const;

/** The refusal without a backend that offers notifications. */
export const WATCH_UNAVAILABLE = refuse(
  "refused",
  "Watching needs a backend with feature notifications",
  { problem: "urn:chlorofil:problem:not-implemented" },
);

/** Registers the tool with `hooks` (null = no backend); returns the unregister. */
export function registerWatchTools(
  registry: CommandRegistry,
  hooks: WatchToolHooks | null,
): () => void {
  const available = () => hooks?.available() ?? false;
  return registry.register({
    name: "workspace.watch",
    title: "Watch card",
    description:
      "Follows a card for the signed-in user: they are notified (inbox, push, channels, per their preferences) when someone else changes it, or with subtree any card under it, and once when it is deleted. watching: false stops. subtree defaults to the current watch's (else false).",
    inputSchema: {
      type: "object",
      properties: {
        cardId: CARD_ID,
        subtree: {
          type: "boolean",
          description: "Also every card under it.",
        },
        watching: { type: "boolean", description: "true watches, false stops watching." },
      },
      required: ["cardId", "watching"],
      additionalProperties: false,
    },
    outputSchema: WATCH_OUTPUT,
    annotations: IDEMPOTENT,
    exposedTo: ["ui", "assistant"],
    canCall: ({ cardId, watching }, { state }) => {
      if (!available()) return WATCH_UNAVAILABLE;
      return watching ? cardExists(state, cardId) : true;
    },
    handler: async ({ cardId, subtree, watching }): Promise<JsonObject> => {
      if (!hooks) throw new ToolError(WATCH_UNAVAILABLE);
      const { watches } = hooks;
      if (!watches.get().loaded) await watches.refresh();
      const current = watchOf(watches.get(), cardId);
      if (!watching) {
        if (current) await viaBackend(() => watches.remove(current.id));
        return { watching: false, subtree: false };
      }
      const watch = await viaBackend(() =>
        watches.put(cardId, subtree ?? current?.subtree ?? false),
      );
      return { watching: true, subtree: watch.subtree, id: watch.id };
    },
    _meta: { "chlorofil/operationId": "putWatch" },
  });
}
