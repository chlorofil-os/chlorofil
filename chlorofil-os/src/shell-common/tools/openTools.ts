/**
 * Tools that open shell UI (spec 07-commands §5): the title editor, the quick switcher, the card
 * menu, Settings and the card pickers. Each calls a shell hook.
 */
import type { CommandRegistry, ToolDef } from "@/core/commandTypes";
import { ToolError } from "@/core/toolResults";
import { readOnlyRefusal, selectReadOnly } from "@/core/access";
import { type CardId, LINK_TYPE, type WorkspaceState } from "@/core/model";
import { isRefusal, type Refusal, refuse } from "@/core/refusal";
import { addChildProblem, binnedProblem, placeSourceProblem } from "@/core/rules";

import {
  CARD_ID,
  CARD_IDS,
  cardExists,
  cardOrReason,
  MUTATING,
  READ_ONLY,
  renamable,
} from "@/core/tools/common";
import type { UiToolHooks } from "./ui";

const NOT_ON_SCREEN = refuse("titleNotOnScreen", "The card's title is not on screen");

/**
 * `canCall` of the pickers: the card exists, is not in a bin, for a move is not one the caller may
 * only view (a copy only reads it), and passes the source side of a leave or a copy (spec 01-model
 * §3, spec 05-shell §4.5: `placeSourceProblem`); each destination's own refusal shows on its row.
 */
function placeable(state: WorkspaceState, id: CardId, move: boolean): true | Refusal {
  const node = cardOrReason(state, id);
  if (isRefusal(node)) return node;
  const binned = binnedProblem(state.tree, id);
  if (binned) return binned;
  if (move && selectReadOnly(state, id)) return readOnlyRefusal(id);
  return placeSourceProblem(state.tree, id, !move);
}

const CARD_ARG = {
  type: "object",
  properties: { cardId: CARD_ID },
  required: ["cardId"],
  additionalProperties: false,
} as const;

type CardTool = ToolDef<typeof CARD_ARG, null>;

/**
 * A read-only, client-only `ui` tool that opens shell UI for one card (`cardId`); `canCall`
 * defaults to the card existing.
 */
function cardTool({
  canCall = ({ cardId }, { state }) => cardExists(state, cardId),
  ...def
}: Pick<CardTool, "name" | "title" | "description" | "handler"> &
  Partial<Pick<CardTool, "canCall">>): CardTool {
  return {
    ...def,
    inputSchema: CARD_ARG,
    annotations: READ_ONLY,
    exposedTo: ["ui"],
    sync: true,
    canCall,
    _meta: { "chlorofil/clientOnly": true },
  };
}

/** The pickers' arguments: the card, and the selection it heads for a bulk move or copy. */
const PICKER_ARG = {
  type: "object",
  properties: { cardId: CARD_ID, cardIds: CARD_IDS },
  required: ["cardId"],
  additionalProperties: false,
} as const;

/**
 * `ui.movePicker.open` / `ui.copyPicker.open` (spec 05-shell §4.5, §4.10): the picker for `cardId`,
 * or with `cardIds` for those cards (the bulk menu's Move to…); every card must be `placeable`.
 */
function pickerTool(
  mode: "move" | "copy",
  openPicker: UiToolHooks["openPicker"],
): ToolDef<typeof PICKER_ARG, null> {
  const move = mode === "move";
  return {
    name: move ? "ui.movePicker.open" : "ui.copyPicker.open",
    title: move ? "Move to…" : "Copy to…",
    description: move
      ? "Opens the Move picker for a card (or the cards of cardIds): choose the card it moves into."
      : "Opens the Move picker in Copy mode for a card (or the cards of cardIds): choose where its copy goes.",
    inputSchema: PICKER_ARG,
    annotations: READ_ONLY,
    exposedTo: ["ui"],
    sync: true,
    canCall: ({ cardId, cardIds = [] }, { state }) => {
      for (const id of [cardId, ...cardIds]) {
        const allowed = placeable(state, id, move);
        if (allowed !== true) return allowed;
      }
      return true;
    },
    handler: ({ cardId, cardIds }) => {
      openPicker({ mode, cardId, ...(cardIds && cardIds.length > 1 ? { cardIds } : {}) });
      return null;
    },
    _meta: { "chlorofil/clientOnly": true },
  };
}

/** Registers the tools; returns their unregister functions. */
export function registerOpenTools(
  registry: CommandRegistry,
  {
    hasTitle,
    beginRename,
    openSwitcher,
    openCardMenu,
    openSettings,
    openPicker,
  }: Omit<UiToolHooks, "layout" | "panel">,
): (() => void)[] {
  return [
    registry.register({
      name: "ui.card.beginRename",
      title: "Start renaming",
      description: "Puts a card's title on screen into edit mode.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId }, { state }) => {
        const allowed = renamable(state, cardId);
        if (allowed !== true) return allowed;
        return hasTitle(cardId) ? true : NOT_ON_SCREEN;
      },
      handler: ({ cardId }) => {
        if (!beginRename(cardId)) throw new ToolError(NOT_ON_SCREEN);
        return null;
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.switcher.open",
      title: "Jump to card",
      description: "Opens the quick switcher, optionally with a query typed in.",
      inputSchema: {
        type: "object",
        properties: { query: { type: "string", maxLength: 200 } },
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui"],
      sync: true,
      handler: ({ query = "" }) => {
        openSwitcher(query);
        return null;
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register(
      cardTool({
        name: "ui.cardMenu.open",
        title: "Card actions",
        description: "Opens a card's menu of actions.",
        handler: ({ cardId }) => {
          if (!openCardMenu(cardId)) {
            throw new ToolError(refuse("notOnScreen", "The card is not on screen"));
          }
          return null;
        },
      }),
    ),

    registry.register(
      cardTool({
        name: "ui.settings.open",
        title: "Card settings",
        description:
          "Opens a card's Settings dialog: type, UUID, number, home path, counts and the type's own settings.",
        handler: ({ cardId }) => {
          openSettings(cardId);
          return null;
        },
      }),
    ),

    registry.register(pickerTool("move", openPicker)),

    registry.register(pickerTool("copy", openPicker)),

    registry.register({
      name: "ui.linkPicker.open",
      title: "Link to existing card…",
      description:
        "Opens the card picker to choose the card a new link card under parentId points to.",
      inputSchema: {
        type: "object",
        properties: { parentId: CARD_ID },
        required: ["parentId"],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ parentId }, { state }) => addChildProblem(state.tree, parentId, LINK_TYPE),
      handler: ({ parentId }) => {
        openPicker({ mode: "link", parentId });
        return null;
      },
      _meta: { "chlorofil/clientOnly": true },
    }),
  ];
}
