/**
 * Pin tools `ui.pins.*` (spec 07-commands §5, spec 05-shell §2.3): the navigation panel's Pinned
 * section.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import type { CardId, WorkspaceState } from "@/core/model";
import { type Refusal, refuse } from "@/core/refusal";
import type { WorkspaceAction } from "@/core/workspace";
import { CARD_ID, cardExists, commit, IDEMPOTENT, INDEX, MUTATING } from "@/core/tools/common";

/** `structuredContent` of the `ui.pins.*` tools; shells read it with `conforms`. */
export const PIN_OUTPUT = {
  type: "object",
  properties: { id: { type: "string" }, pinned: { type: "array", items: { type: "string" } } },
  required: ["id", "pinned"],
} as const;

const NOT_PINNED = refuse("notPinned", "This card is not pinned");

function pinnedCard(state: WorkspaceState, id: CardId): true | Refusal {
  const exists = cardExists(state, id);
  if (exists !== true) return exists;
  return state.ui.pinned.includes(id) ? true : NOT_PINNED;
}

const pinResult = (id: CardId, state: WorkspaceState) => ({ id, pinned: [...state.ui.pinned] });

/** Registers the tools; returns their unregister functions. */
export function registerPinTools(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: "ui.pins.add",
      title: "Pin to panel",
      description:
        "Pins a card to the navigation panel, at index among the pins (last if omitted). Does not change focus.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, index: INDEX },
        required: ["cardId"],
        additionalProperties: false,
      },
      outputSchema: PIN_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: ({ cardId }, { state }) => {
        const exists = cardExists(state, cardId);
        if (exists !== true) return exists;
        return state.ui.pinned.includes(cardId)
          ? refuse("alreadyPinned", "This card is already pinned")
          : true;
      },
      handler: ({ cardId, index }, env) => {
        const action: WorkspaceAction =
          index === undefined ? { type: "pin", id: cardId } : { type: "pin", id: cardId, index };
        return pinResult(cardId, commit(env, action, "The card could not be pinned"));
      },
      _meta: { "chlorofil/action": "pin", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.pins.remove",
      title: "Unpin from panel",
      description: "Removes a card from the navigation panel's Pinned section.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID },
        required: ["cardId"],
        additionalProperties: false,
      },
      outputSchema: PIN_OUTPUT,
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: ({ cardId }, { state }) => pinnedCard(state, cardId),
      handler: ({ cardId }, env) =>
        pinResult(cardId, commit(env, { type: "unpin", id: cardId }, NOT_PINNED)),
      _meta: { "chlorofil/action": "unpin", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.pins.move",
      title: "Move pin",
      description:
        "Moves a pinned card to index among the pins (0 = first). Before the first or past the last is refused.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, index: { ...INDEX, minimum: -1 } },
        required: ["cardId", "index"],
        additionalProperties: false,
      },
      outputSchema: PIN_OUTPUT,
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: ({ cardId, index }, { state }) => {
        const isPinned = pinnedCard(state, cardId);
        if (isPinned !== true) return isPinned;
        if (index < 0) return refuse("firstPin", "Already the first pin");
        return index < state.ui.pinned.length ? true : refuse("lastPin", "Already the last pin");
      },
      /** Idempotent: the same position again changes nothing and is not an error. */
      handler: ({ cardId, index }, env) => {
        const state = env.dispatch({ type: "movePin", id: cardId, index });
        return pinResult(cardId, state);
      },
      _meta: { "chlorofil/action": "movePin", "chlorofil/clientOnly": true },
    }),
  ];
}
