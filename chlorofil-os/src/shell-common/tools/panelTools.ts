/**
 * Panel tools (spec 07-commands §5, spec 05-shell §2.3, §1.4, 08-assistant §1): show or hide the
 * navigation panel, resize it, collapse its sections, expand tree rows; dock a card beside the
 * stage or undock it; open the assistant (dock the nearest assistant card, adding one when there is
 * none).
 */
import type { CommandRegistry } from "@/core/commandTypes";
import type { JsonValue } from "@/core/jsonSchema";
import {
  capabilitiesOf,
  type CardId,
  type DockPosition,
  type WorkspaceState,
  type CardNode,
  DOCK_HEIGHT,
  DOCK_WIDTH,
  type LayoutOptions,
  PANEL_WIDTH,
  liveChildren,
  ROOT_ID,
} from "@/core/model";
import { NOT_FOUND, type Refusal, refuse } from "@/core/refusal";
import { addChildProblem, dockProblem } from "@/core/rules";
import {
  selectDocked,
  selectDockSlot,
  selectInBin,
  selectNode,
  selectPanelOpen,
  selectPath,
} from "@/core/selectors";
import { selectDockActiveTargetId } from "@/core/dock";
import { ToolError } from "@/core/toolResults";
import { CARD_ID, cardExists, commit, IDEMPOTENT, MUTATING, NO_ARGS } from "@/core/tools/common";
import type { PanelHost } from "@/core";

const NOTHING_DOCKED = refuse("refused", "Nothing is docked");

/**
 * `notDocked` `{ cardId }` for a named card that is in neither dock slot (spec 07-commands §5.3).
 */
const notDocked = (cardId: string): Refusal =>
  refuse("notDocked", "This card is not docked", { cardId });

const SECTION = { enum: ["pinned", "recent", "cards"] } as const;

/** Registers the tools; returns their unregister functions. */
export function registerPanelTools(
  registry: CommandRegistry,
  layout: LayoutOptions,
  panel: PanelHost,
): (() => void)[] {
  return [
    registry.register({
      name: "ui.panel.toggle",
      title: "Show or hide the navigation panel",
      description:
        "Opens (open: true) or closes (open: false) the navigation panel; without open, toggles it.",
      inputSchema: {
        type: "object",
        properties: { open: { type: "boolean" } },
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      /**
       * A peek is not "open" (spec 05-shell §2.3): closing hides it, opening or toggling makes it
       * stay. The `classic` overlay below 1024px is shell-local: `ui.panelVisible` stays untouched.
       */
      handler: ({ open }, env) => {
        if (panel.peeking()) panel.endPeek();
        const local = panel.localOpen();
        const current = local ?? selectPanelOpen(env.state, layout);
        const next = open ?? !current;
        if (local !== undefined) {
          panel.setLocalOpen(next);
        } else if (next !== current) {
          env.dispatch({ type: "togglePanel", open: next });
        }
        return { open: next };
      },
      _meta: { "chlorofil/action": "togglePanel", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.panel.setSection",
      title: "Collapse or expand a panel section",
      description:
        "Collapses or expands the Pinned, Recent or Cards section of the navigation panel.",
      inputSchema: {
        type: "object",
        properties: { section: SECTION, collapsed: { type: "boolean" } },
        required: ["section", "collapsed"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      handler: ({ section, collapsed }, env) => {
        env.dispatch({ type: "setSectionCollapsed", section, collapsed });
        return { section, collapsed };
      },
      _meta: { "chlorofil/action": "setSectionCollapsed", "chlorofil/clientOnly": true },
    }),

    registerWidthTool(registry, {
      name: "ui.panel.setWidth",
      title: "Resize navigation panel",
      what: "the navigation panel",
      range: PANEL_WIDTH,
      action: "setPanelWidth",
    }),

    registry.register({
      name: "ui.tree.setExpanded",
      title: "Expand or collapse a tree row",
      description: "Shows or hides a card's children in the navigation panel's Cards tree.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID, expanded: { type: "boolean" } },
        required: ["cardId", "expanded"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId }, { state }) => cardExists(state, cardId),
      handler: ({ cardId, expanded }, env) => {
        env.dispatch({ type: "setRowExpanded", id: cardId, expanded });
        return { id: cardId, expanded };
      },
      _meta: { "chlorofil/action": "setRowExpanded", "chlorofil/clientOnly": true },
    }),
  ];
}

/** Registers a tool that sets a width kept on this device. */
function registerWidthTool(
  registry: CommandRegistry,
  tool: {
    readonly name: string;
    readonly title: string;
    readonly what: string;
    readonly range: { readonly min: number; readonly max: number };
    readonly action: "setPanelWidth" | "setDockWidth";
  },
): () => void {
  const { min, max } = tool.range;
  return registry.register({
    name: tool.name,
    title: tool.title,
    description: `Sets the width of ${tool.what}, in px (${String(min)} to ${String(max)}), on this device.`,
    inputSchema: {
      type: "object",
      properties: { width: { type: "integer", minimum: min, maximum: max } },
      required: ["width"],
      additionalProperties: false,
    },
    annotations: IDEMPOTENT,
    exposedTo: ["ui"],
    sync: true,
    handler: ({ width }, env) => {
      env.dispatch({ type: tool.action, width });
      return { width };
    },
    _meta: { "chlorofil/action": tool.action, "chlorofil/clientOnly": true },
  });
}

/**
 * The slot `ui.card.undock` undocks from and the card it undocks, the slot's active tab: the one
 * `position` names, else the side slot when a card is there, else the bottom one; undefined when
 * that slot is empty.
 */
function undockTarget(
  { tree, ui }: Pick<WorkspaceState, "tree" | "ui">,
  position: DockPosition | undefined,
): { readonly position: DockPosition; readonly id: CardId } | undefined {
  const target = position ?? (ui.dockedCardId === undefined ? "bottom" : "side");
  const id = selectDocked(ui, target);
  return id === undefined
    ? undefined
    : { position: target, id: selectDockActiveTargetId(tree, target) ?? id };
}

/**
 * Registers `ui.dock.setHeight` (spec 05-shell §1.4, decision 239): the bottom dock's height, a
 * device pref.
 */
function registerDockHeightTool(registry: CommandRegistry): () => void {
  return registry.register({
    name: "ui.dock.setHeight",
    title: "Resize dock",
    description: `Sets the height of the dock under the stage, in px (${String(DOCK_HEIGHT.min)} to ${String(DOCK_HEIGHT.max)}), on this device.`,
    inputSchema: {
      type: "object",
      properties: {
        height: { type: "integer", minimum: DOCK_HEIGHT.min, maximum: DOCK_HEIGHT.max },
      },
      required: ["height"],
      additionalProperties: false,
    },
    annotations: IDEMPOTENT,
    exposedTo: ["ui"],
    sync: true,
    handler: ({ height }, env) => {
      env.dispatch({ type: "setDockHeight", height });
      return { height };
    },
    _meta: { "chlorofil/action": "setDockHeight", "chlorofil/clientOnly": true },
  });
}

const DOCK_DESCRIPTION =
  "Shows a card's full view in the side slot beside the stage, replacing any docked card; the stage moves to the card's parent only when it showed the card or a card inside it.";

/** The `position` argument of the dock tools in a shell with the bottom slot (decision 239). */
const DOCK_SLOT = {
  type: "string",
  enum: ["side", "bottom"],
  description: "The dock slot: beside the stage (default) or the row under it.",
} as const;

/**
 * Registers the dock's tools (spec 05-shell §1.4). With `bottom` (a shell with the bottom slot,
 * decision 239) they take `position`: docking a card that sits in the other slot moves it, and
 * `ui.card.undock` without `cardId` or `position` undocks the side slot's active tab, else the
 * bottom one's. The width and the height are device prefs (plan decision 123): no audit entry,
 * kept on import.
 */
export function registerDockTools(registry: CommandRegistry, bottom = false): (() => void)[] {
  const properties: { readonly cardId: typeof CARD_ID; readonly position?: typeof DOCK_SLOT } =
    bottom ? { cardId: CARD_ID, position: DOCK_SLOT } : { cardId: CARD_ID };
  const named = (position: JsonValue | undefined): DockPosition | undefined =>
    position === "side" || position === "bottom" ? position : undefined;
  const undocked = (state: WorkspaceState, position: JsonValue | undefined) =>
    undockTarget(state, bottom ? named(position) : "side");
  return [
    ...(bottom ? [registerDockHeightTool(registry)] : []),
    registry.register({
      name: "ui.card.dock",
      title: bottom ? "Dock" : "Dock to side",
      description: bottom
        ? `${DOCK_DESCRIPTION} With position "bottom": in the row under the stage instead, which holds its own card.`
        : DOCK_DESCRIPTION,
      inputSchema: {
        type: "object",
        properties,
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId }, { state }) => dockProblem(state.tree, cardId),
      handler: ({ cardId, position }, env) => {
        env.dispatch({
          type: "dock",
          id: cardId,
          position: named(position) ?? "side",
          linkId: env.newId(),
          stamp: env.stamp(),
        });
        return { id: cardId };
      },
      _meta: { "chlorofil/action": "dock", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.card.undock",
      title: "Undock",
      description: bottom
        ? "Undocks cardId wherever docked, else the active tab of the slot named by position, else of the side slot when a card is docked there, else of the bottom one (a slot closes with its last tab), and puts the undocked card's parent on the stage."
        : "Undocks cardId, else the active tab beside the stage (the slot closes with its last tab), and puts the undocked card's parent on the stage.",
      inputSchema: { type: "object", properties, additionalProperties: false },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId, position }, { state }) =>
        cardId !== undefined
          ? selectDockSlot(state, cardId) !== undefined || notDocked(cardId)
          : undocked(state, position) !== undefined || NOTHING_DOCKED,
      handler: ({ cardId, position }, env) => {
        if (cardId !== undefined) {
          const slot = selectDockSlot(env.state, cardId);
          if (!slot) throw new ToolError(notDocked(cardId));
          env.dispatch({ type: "undock", id: cardId, position: slot });
          return { id: cardId };
        }
        const target = undocked(env.state, position);
        if (target === undefined) throw new ToolError(NOTHING_DOCKED);
        env.dispatch({ type: "undock", position: target.position });
        return { id: target.id };
      },
      _meta: { "chlorofil/action": "undock", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.dock.activate",
      title: "Activate dock tab",
      description: "Makes a card's tab active in its dock slot.",
      inputSchema: {
        type: "object",
        properties,
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId }, { state }) =>
        selectDockSlot(state, cardId) !== undefined || notDocked(cardId),
      handler: ({ cardId, position }, env) => {
        const slot = named(position) ?? selectDockSlot(env.state, cardId) ?? "side";
        env.dispatch({ type: "activateDockTab", id: cardId, position: slot });
        return { id: cardId };
      },
      _meta: { "chlorofil/action": "activateDockTab", "chlorofil/clientOnly": true },
    }),

    registerWidthTool(registry, {
      name: "ui.dock.setWidth",
      title: "Resize dock",
      what: "the side slot beside the stage",
      range: DOCK_WIDTH,
      action: "setDockWidth",
    }),
  ];
}

/**
 * The dockable card of `type` nearest the focus (spec 08-assistant §1): the focused card or the
 * first in its subtree (breadth first, bin items skipped), else a child of the nearest ancestor
 * that has one. Cards with `canDock` off are skipped (spec 05-shell §1.4).
 */
function nearestOfType(tree: CardNode, focusId: CardId, type: string): CardId | undefined {
  const focus = selectNode(tree, focusId) ?? tree;
  const fits = (node: CardNode) => node.type === type && capabilitiesOf(node).canDock;
  const queue = [focus];
  for (let node = queue.shift(); node; node = queue.shift()) {
    if (fits(node) && !selectInBin(tree, node.id)) return node.id;
    queue.push(...liveChildren(node));
  }
  const path = selectPath(tree, focus.id);
  for (let i = path.length - 2; i >= 0; i--) {
    const at = path[i];
    const hit = at && liveChildren(at).find(fits);
    if (hit) return hit.id;
  }
  return undefined;
}

/** The focused card or its nearest ancestor that accepts a new card of `type`. */
function parentFor(tree: CardNode, focusId: CardId, type: string): CardId | Refusal {
  const path = selectPath(tree, focusId);
  let first: Refusal | undefined;
  for (let i = path.length - 1; i >= 0; i--) {
    const id = path[i]?.id ?? ROOT_ID;
    const problem = addChildProblem(tree, id, type);
    if (problem === true) return id;
    first ??= problem;
  }
  return first ?? NOT_FOUND;
}

/**
 * `ui.assistant.open` (spec 08-assistant §1): docks the assistant card nearest the focus, creating
 * one of `type` under the focused card (or its nearest ancestor that accepts it) when there is
 * none. The stage keeps its focus. Registered by a shell that offers the assistant.
 */
export function registerAssistantOpen(registry: CommandRegistry, type: string): () => void {
  return registry.register({
    name: "ui.assistant.open",
    title: "Open the assistant",
    description:
      "Docks the dockable assistant card nearest the focused card beside the stage, adding one under the focused card when there is none.",
    inputSchema: NO_ARGS,
    annotations: MUTATING,
    exposedTo: ["ui"],
    sync: true,
    canCall: (_args, { state }) => {
      const { tree, ui } = state;
      const found = nearestOfType(tree, ui.focusId, type);
      if (found !== undefined) return dockProblem(tree, found);
      const parent = parentFor(tree, ui.focusId, type);
      if (typeof parent !== "string") return parent;
      const docking = dockProblem(tree, parent);
      return docking !== true && docking.code === "readOnly" ? docking : true;
    },
    handler: (_args, env) => {
      const { tree, ui } = env.state;
      let id = nearestOfType(tree, ui.focusId, type);
      const created = id === undefined;
      if (id === undefined) {
        const parentId = parentFor(tree, ui.focusId, type);
        if (typeof parentId !== "string") throw new ToolError(parentId);
        id = env.newId();
        commit(
          env,
          { type: "addChild", id, parentId, cardType: type, stamp: env.stamp() },
          "The card could not be added",
        );
      }
      env.dispatch({ type: "dock", id, linkId: env.newId(), stamp: env.stamp() });
      return { id, created };
    },
    _meta: { "chlorofil/action": "dock", "chlorofil/clientOnly": true },
  });
}
