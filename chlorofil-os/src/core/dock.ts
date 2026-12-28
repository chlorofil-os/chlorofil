/**
 * Core dock and tabs layout state (spec 05-shell §1.4, plan decisions 245–247):
 * - `tabs` layout: an 8th container layout with a tablist strip and active child view.
 * - `dock` card: system-managed card per slot (side / bottom), layout fixed to `tabs`.
 * - Link-based docking: docking a card adds a link card pointing to it into the slot's dock card
 *   and activates it. Undocking removes the link. Closing empty dock card removes it.
 */
import {
  type CardId,
  type CardNode,
  type CardSnapshot,
  type DockPosition,
  type Stamp,
  createdStamps,
  touched,
  DOCK_BOTTOM_ID,
  DOCK_SIDE_ID,
  DOCK_TYPE,
  LINK_TYPE,
  LOCAL_PRINCIPAL,
  newId,
  UNSTAMPED,
  type WorkspaceState,
} from "./model";
import { linkData, linkTargetId } from "./links";
import { selectDockable, selectDocked, selectNode } from "./selectors";
import type { CardLayoutOptions } from "./view";

export { DOCK_BOTTOM_ID, DOCK_SIDE_ID };

/** The stable ID of the system dock card for `position`. */
export function dockCardId(position: DockPosition = "side"): CardId {
  return position === "bottom" ? DOCK_BOTTOM_ID : DOCK_SIDE_ID;
}

/** Whether `id` is a system dock card ID. */
export function isDockCardId(id: CardId): boolean {
  return id === DOCK_SIDE_ID || id === DOCK_BOTTOM_ID;
}

/** Whether `node` is a system dock card. */
export function isDockCard(node: CardNode): boolean {
  return node.type === DOCK_TYPE;
}

/** The system dock card for `position`, if present. */
export function selectDockNode(
  tree: CardNode,
  position: DockPosition = "side",
): CardNode | undefined {
  const id = dockCardId(position);
  return tree.children.find((c) => c.id === id && c.type === DOCK_TYPE);
}

/** The child link cards of the dock card for `position`. */
export function selectDockLinks(
  tree: CardNode,
  position: DockPosition = "side",
): readonly CardNode[] {
  const dock = selectDockNode(tree, position);
  return dock ? dock.children.filter((c) => c.type === LINK_TYPE) : [];
}

function optionsOf(dock: CardNode): CardLayoutOptions {
  return (dock.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions ?? {};
}

/** `tree` with `tabs` in `dock` and `active` showing; a dock card left without tabs goes. */
function withTabs(
  tree: CardNode,
  dock: CardNode,
  tabs: readonly CardNode[],
  active: CardId | undefined,
): CardNode {
  const data = { ...(dock.data as object), layoutOptions: { ...optionsOf(dock), active } };
  const next: CardNode = { ...dock, data, children: tabs };
  const children = tabs.length
    ? tree.children.map((c) => (c.id === dock.id ? next : c))
    : tree.children.filter((c) => c.id !== dock.id);
  return { ...tree, children };
}

/** Whether `link` is the tab `id` names: by its own id or its target's. */
const isTabOf = (id: CardId) => (link: CardNode) => link.id === id || linkTargetId(link) === id;

/** The ID of the active link card in the dock card for `position`. */
export function selectDockActiveLinkId(
  tree: CardNode,
  position: DockPosition = "side",
): CardId | undefined {
  const dock = selectDockNode(tree, position);
  const links = selectDockLinks(tree, position);
  return (links.find((l) => l.id === (dock && optionsOf(dock).active)) ?? links[0])?.id;
}

/** The target card ID of the active tab in the dock card for `position`. */
export function selectDockActiveTargetId(
  tree: CardNode,
  position: DockPosition = "side",
): CardId | undefined {
  const linkId = selectDockActiveLinkId(tree, position);
  const link = selectDockLinks(tree, position).find((c) => c.id === linkId);
  return link && linkTargetId(link);
}

/** Creates a fresh system dock card; without a `stamp`, stamped `now` (the clock's by default). */
export function createDockCard(
  position: DockPosition = "side",
  now?: Date,
  stamp?: Stamp,
): CardNode {
  const meta = createdStamps(stamp ?? { at: (now ?? new Date()).toISOString(), by: "local" });
  return {
    ...meta,
    id: dockCardId(position),
    type: DOCK_TYPE,
    title: position === "bottom" ? "Bottom dock" : "Dock",
    autoTitle: false,
    capabilities: {
      canDock: false,
      canMoveOut: false,
      canMoveChildrenOut: false,
      canCopy: false,
      canDelete: false,
      canRename: false,
      canResize: false,
      canAddChildren: false,
    },
    data: { layout: "tabs", layoutOptions: {} },
    children: [],
  };
}

/**
 * Creates a link card for `targetId`, a dock card's tab: `id` (a UUID, as the contract requires),
 * a fresh one by default; without a `stamp`, stamped `now` (the clock's by default).
 */
export function createDockLink(
  targetId: CardId,
  targetTitle: string,
  now?: Date,
  stamp?: Stamp,
  id?: CardId,
): CardNode {
  const meta = createdStamps(stamp ?? { at: (now ?? new Date()).toISOString(), by: "local" });
  return {
    ...meta,
    id: id ?? newId(),
    type: LINK_TYPE,
    title: targetTitle,
    autoTitle: true,
    capabilities: { canDock: false, canCopy: false },
    data: linkData(targetId),
    children: [],
  };
}

/** Result of docking a card. */
export interface DockResult {
  readonly tree: CardNode;
  readonly dockCardId: CardId;
  readonly linkId: CardId;
}

/**
 * The id of `cardId`'s tab in `position` when the caller gave none: always the same UUID for the
 * same card and slot (32-bit FNV-1a, four seeds), since the reducer makes no ids (spec 01-model
 * §3). A tab that changes slot is a new link, so each slot has its own.
 */
function derivedLinkId(cardId: CardId, position: DockPosition): CardId {
  const word = (seed: number) => {
    let hash = 0x811c9dc5 ^ seed;
    for (const char of `${position}:${cardId}`)
      hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193);
    return (hash >>> 0).toString(16).padStart(8, "0");
  };
  const hex = [1, 2, 3, 4].map(word).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

/**
 * Docks card `cardId` into `position` (decision 247). Pure: a new tab gets `linkId` and `stamp`,
 * which the tool gives; without them a derived id and `UNSTAMPED`.
 */
export function dockCardInTree(
  tree: CardNode,
  cardId: CardId,
  position: DockPosition = "side",
  stamp: Stamp = UNSTAMPED,
  newLinkId: CardId = derivedLinkId(cardId, position),
): DockResult | undefined {
  const target = selectNode(tree, cardId);
  if (!target || !selectDockable(tree, cardId)) return undefined;

  let next = removeDockLink(tree, cardId, position === "side" ? "bottom" : "side");
  let dock = selectDockNode(next, position);
  if (!dock) {
    dock = createDockCard(position, undefined, stamp);
    next = { ...next, children: [...next.children, dock] };
  }
  const existing = dock.children.find((c) => linkTargetId(c) === cardId);
  const link = existing ?? createDockLink(cardId, target.title, undefined, stamp, newLinkId);
  const tabs = existing ? dock.children : [...dock.children, link];
  const tabbed = { ...dock, data: { ...(dock.data as object), layout: "tabs" } };
  return {
    tree: withTabs(next, touched(tabbed, stamp), tabs, link.id),
    dockCardId: dock.id,
    linkId: link.id,
  };
}

/** Removes a dock link for `cardId` (or the active tab if omitted) from `position`. */
export function removeDockLink(
  tree: CardNode,
  cardId?: CardId,
  position: DockPosition = "side",
): CardNode {
  const dock = selectDockNode(tree, position);
  if (!dock) return tree;
  const { active } = optionsOf(dock);
  const at =
    cardId === undefined
      ? Math.max(
          dock.children.findIndex((c) => c.id === active),
          0,
        )
      : dock.children.findIndex(isTabOf(cardId));
  const removed = dock.children[at];
  if (!removed) return tree;
  const tabs = dock.children.filter((c) => c !== removed);
  const neighbour = tabs[at] ?? tabs.at(-1);
  return withTabs(tree, dock, tabs, active === removed.id ? neighbour?.id : active);
}

/** Activates tab for `cardId` in `position`; the same tree when that tab shows already. */
export function activateDockTabInTree(
  tree: CardNode,
  cardId: CardId,
  position?: DockPosition,
): CardNode {
  const inSide = selectDockNode(tree, "side")?.children.some(isTabOf(cardId));
  const dock = selectDockNode(tree, position ?? (inSide ? "side" : "bottom"));
  const link = dock?.children.find(isTabOf(cardId));
  if (!dock || !link || optionsOf(dock).active === link.id) return tree;
  return withTabs(tree, dock, dock.children, link.id);
}

/** The tabs of `tree`: every card inside a dock card, by id. */
function dockTabIds(tree: CardNode): CardId[] {
  return tree.children.filter(isDockCard).flatMap((d) => d.children.map((l) => l.id));
}

/** The tabs only one of `before` and `after` has: what docking, undocking or a prune changed. */
export function changedDockTabs(before: CardNode, after: CardNode): CardId[] {
  const was = new Set(dockTabIds(before));
  const now = new Set(dockTabIds(after));
  return [...[...was].filter((id) => !now.has(id)), ...[...now].filter((id) => !was.has(id))];
}

/**
 * `tree` ready for records that write or delete dock tabs (undo and redo, decision 247): the tabs
 * in `deletes` are closed as undocking does (their ids are left out of the returned `deletes`),
 * and a slot that gets a tab in `upserts` has its dock card, stamped by `stamp`, else as that tab.
 */
export function prepareDockRecords(
  tree: CardNode,
  upserts: readonly CardSnapshot[],
  deletes: readonly CardId[],
  stamp?: Stamp,
): { readonly tree: CardNode; readonly deletes: readonly CardId[] } {
  let next = tree;
  const rest: CardId[] = [];
  for (const id of deletes) {
    const position = (["side", "bottom"] as const).find((p) =>
      selectDockNode(next, p)?.children.some((l) => l.id === id),
    );
    if (position) next = removeDockLink(next, id, position);
    else rest.push(id);
  }
  for (const position of ["side", "bottom"] as const) {
    const id = dockCardId(position);
    const tab = upserts.find((r) => r.parentId === id);
    if (!tab || upserts.some((r) => r.id === id) || selectNode(next, id)) continue;
    const made = stamp ?? { at: tab.updatedAt, by: tab.updatedBy };
    next = { ...next, children: [...next.children, createDockCard(position, undefined, made)] };
  }
  return { tree: next, deletes: rest };
}

/**
 * `state` with a dock card for each slot whose `ui` names a card that is in none (a `ui` stored
 * before dock cards, or put on another tree; spec 05-shell §1.4), its tab a fresh id. For whoever
 * brings a whole workspace in (load, another tab's state): the reducer makes no ids, and empties
 * such a slot.
 */
export function adoptDocked<S extends Pick<WorkspaceState, "tree" | "ui">>(state: S): S {
  let { tree } = state;
  for (const position of ["side", "bottom"] as const) {
    const held = selectDocked(state.ui, position);
    if (held === undefined || held === state.ui.focusId) continue;
    if (selectDockActiveTargetId(tree, position) !== undefined) continue;
    if (
      tree.children.some((c) => isDockCard(c) && c.children.some((l) => linkTargetId(l) === held))
    )
      continue;
    const stamp = { at: new Date().toISOString(), by: LOCAL_PRINCIPAL };
    tree = dockCardInTree(tree, held, position, stamp, newId())?.tree ?? tree;
  }
  return tree === state.tree ? state : { ...state, tree };
}

/**
 * Prunes any dock links whose targets are no longer dockable in `tree`; an active link pruned
 * passes the tab to its right neighbour, else its left (spec 05-shell §1.4).
 */
export function pruneDockTree(tree: CardNode): CardNode {
  let next = tree;
  for (const dock of tree.children.filter(isDockCard)) {
    const tabs = dock.children.filter((l) => {
      const target = linkTargetId(l);
      return target !== undefined && selectDockable(tree, target);
    });
    if (tabs.length === dock.children.length) continue;
    const at = dock.children.findIndex((l) => l.id === optionsOf(dock).active);
    const kept = dock.children.slice(Math.max(at, 0)).find((l) => tabs.includes(l));
    next = withTabs(next, dock, tabs, (kept ?? tabs.at(-1))?.id);
  }
  return next;
}
