/**
 * Navigation tools `workspace.nav.*` (spec 07-commands §5, spec 05-shell §2.1, §2.5, §2.6): focus,
 * zoom out, siblings, and browser history back and forward. Open (`workspace.nav.focus` with
 * `open`) and Zoom out are refused `notResizable` for a card with `canResize` off (spec 05-shell
 * §4.8). Opening the docked card (focus, sibling) leaves the stage where it is and answers `{ id,
 * docked: true }`: the shell moves keyboard focus into the dock (spec 05-shell §1.4).
 */
import type { CommandRegistry } from "../commandTypes";
import { ToolError } from "../toolResults";
import { type CardId, capabilitiesOf, type WorkspaceState } from "../model";
import { isRefusal, outsideScope, type Refusal, refuse } from "../refusal";
import {
  selectDockSlot,
  selectNode,
  selectParent,
  selectSibling,
  selectStageCard,
  selectZoomOutTarget,
} from "../selectors";
import { CARD_ID, cardExists, commit, IDEMPOTENT, MUTATING, NO_ARGS } from "./common";

/**
 * `history.back()` / `history.forward()` (a browser module); focus follows via the hash. The
 * `can*` checks say whether there is an entry to go to.
 */
export interface HistoryHooks {
  readonly back: () => void;
  readonly forward: () => void;
  readonly canGoBack: () => boolean;
  readonly canGoForward: () => boolean;
}

const AT_TOP = refuse("atTop", "Already at the top");

/**
 * Card `id` may not change size (spec 05-shell §4.8: `canResize` off): Open (`direction` `in`) and
 * Zoom out (`out`) are refused `notResizable`.
 */
function notResizable(id: CardId, direction: "in" | "out"): Refusal {
  const reason =
    direction === "in" ? "This card cannot be opened" : "This card cannot be zoomed out";
  return refuse("notResizable", reason, { cardId: id, direction });
}

/** Zoom out from the focused card (spec 05-shell §2.1, §4.8): its target, or why there is none. */
function zoomOutCheck(state: WorkspaceState): CardId | Refusal {
  const { focusId } = state.ui;
  const node = selectNode(state.tree, focusId);
  if (!node || !selectParent(state.tree, focusId)) return AT_TOP;
  if (!capabilitiesOf(node).canResize) return notResizable(focusId, "out");
  return selectZoomOutTarget(state) ?? AT_TOP;
}
const NO_SIBLINGS = refuse("noSiblings", "The root has no siblings");

/** Registers the tools; returns their unregister functions. */
export function registerNavTools(registry: CommandRegistry, history: HistoryHooks): (() => void)[] {
  return [
    registry.register({
      name: "workspace.nav.focus",
      title: "Open card",
      description:
        "Puts a card on the stage (zoom in, or jump to any card); for the docked card, the stage stays and the result says docked; for a leaf card, its parent goes on the stage and the result names the leaf as reveal. With open true it is the card's Open control, refused for a card that cannot change size.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, open: { type: "boolean" } },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      /**
       * `open`: the Open control (spec 05-shell §4.8), refused `notResizable` when `canResize` is
       * off.
       */
      canCall: ({ cardId, open }, { state }) => {
        const exists = cardExists(state, cardId);
        if (exists !== true || open !== true) return exists;
        const node = selectNode(state.tree, cardId);
        return node && !capabilitiesOf(node).canResize ? notResizable(cardId, "in") : true;
      },
      /**
       * A leaf is never the stage card (spec 05-shell §2.10, decision 156): its parent is focused
       * and the result names the leaf to reveal (`reveal`), which the shell scrolls to and focuses.
       * A docked card keeps the stage and becomes its slot's active tab (spec 05-shell §1.4).
       */
      handler: ({ cardId }, env) => {
        const stage = selectStageCard(env.state.tree, cardId);
        const reveal = stage === cardId ? {} : { reveal: cardId };
        if (selectDockSlot(env.state, stage) !== undefined) {
          env.dispatch({ type: "activateDockTab", id: stage });
          return { id: stage, docked: true, ...reveal };
        }
        env.dispatch({ type: "focus", id: cardId });
        return { id: stage, ...reveal };
      },
      _meta: { "chlorofil/action": "focus", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.nav.zoomOut",
      title: "Zoom out",
      description: "Puts the parent of the card on the stage there instead.",
      inputSchema: NO_ARGS,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      /**
       * A focus-derived scope (the assistant's) never widens past its own root. Root is `atTop`; a
       * focused card with `canResize` off is `notResizable` (spec 05-shell §4.8).
       */
      canCall: (_args, env) => {
        const target = zoomOutCheck(env.state);
        if (isRefusal(target)) return target;
        return env.inScope(target) ? true : outsideScope(target);
      },
      handler: (_args, env) => {
        const target = zoomOutCheck(env.state);
        if (isRefusal(target)) throw new ToolError(target);
        commit(env, { type: "focus", id: target }, "Could not zoom out");
        return { id: target };
      },
      _meta: { "chlorofil/action": "focus", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.nav.sibling",
      title: "Go to sibling",
      description:
        "Puts the previous (offset -1) or next (offset 1) sibling of the focused card on the stage. No wrap: at either end nothing changes.",
      inputSchema: {
        type: "object",
        properties: { offset: { enum: [-1, 1] } },
        required: ["offset"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: (_args, { state }) =>
        selectParent(state.tree, state.ui.focusId) ? true : NO_SIBLINGS,
      /**
       * The no-sibling error is the spec 05-shell §2.6 live-region wording, so the shell can
       * announce it as is.
       */
      handler: ({ offset }, env) => {
        const { tree, ui } = env.state;
        const parent = selectParent(tree, ui.focusId);
        if (!parent) throw new ToolError(NO_SIBLINGS);
        const target = selectSibling(tree, ui.focusId, offset);
        if (!target) {
          const reason = `${offset < 0 ? "First" : "Last"} card in ${parent.title}`;
          const code = offset < 0 ? "firstSibling" : "lastSibling";
          throw new ToolError(refuse(code, reason, { parent: parent.title }));
        }
        if (!env.inScope(target.id)) throw new ToolError(outsideScope(target.id));
        if (selectDockSlot(env.state, target.id) !== undefined) {
          env.dispatch({ type: "activateDockTab", id: target.id });
          return { id: target.id, docked: true };
        }
        commit(env, { type: "focus", id: target.id }, "Could not open the sibling");
        return { id: target.id };
      },
      _meta: { "chlorofil/action": "focus", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.nav.back",
      title: "Back",
      description: "Goes back one entry in the browser history (the previous card).",
      inputSchema: NO_ARGS,
      annotations: MUTATING,
      exposedTo: ["ui"],
      sync: true,
      canCall: () => (history.canGoBack() ? true : refuse("nothingBack", "Nothing to go back to")),
      handler: () => {
        history.back();
        return null;
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.nav.forward",
      title: "Forward",
      description: "Goes forward one entry in the browser history.",
      inputSchema: NO_ARGS,
      annotations: MUTATING,
      exposedTo: ["ui"],
      sync: true,
      canCall: () =>
        history.canGoForward() ? true : refuse("nothingForward", "Nothing to go forward to"),
      handler: () => {
        history.forward();
        return null;
      },
      _meta: { "chlorofil/clientOnly": true },
    }),
  ];
}
