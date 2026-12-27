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
  newId,
} from "./model";
import { linkData, linkTargetId } from "./links";
import { selectDockable, selectNode } from "./selectors";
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

/** The ID of the active link card in the dock card for `position`. */
export function selectDockActiveLinkId(
  tree: CardNode,
  position: DockPosition = "side",
): CardId | undefined {
  const dock = selectDockNode(tree, position);
  if (!dock) return undefined;
  const active = (dock.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions
    ?.active;
  const links = dock.children.filter((c) => c.type === LINK_TYPE);
  if (links.length === 0) return undefined;
  const activeLink = links.find((l) => l.id === active);
  return activeLink ? activeLink.id : links[0]?.id;
}

/** The target card ID of the active tab in the dock card for `position`. */
export function selectDockActiveTargetId(
  tree: CardNode,
  position: DockPosition = "side",
): CardId | undefined {
  const dock = selectDockNode(tree, position);
  if (!dock) return undefined;
  const linkId = selectDockActiveLinkId(tree, position);
  const link = dock.children.find((c) => c.id === linkId);
  return link ? linkTargetId(link) : undefined;
}

/** Creates a fresh system dock card. */
export function createDockCard(
  position: DockPosition = "side",
  now = new Date(),
  stamp?: Stamp,
): CardNode {
  const meta = createdStamps(stamp ?? { at: now.toISOString(), by: "local" });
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
 * Creates a link card for `targetId`, a dock card's tab (a fresh UUID id, as the contract
 * requires).
 */
export function createDockLink(
  targetId: CardId,
  targetTitle: string,
  now = new Date(),
  stamp?: Stamp,
): CardNode {
  const meta = createdStamps(stamp ?? { at: now.toISOString(), by: "local" });
  return {
    ...meta,
    id: newId(),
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

/** Docks card `cardId` into `position` (decision 247). */
export function dockCardInTree(
  tree: CardNode,
  cardId: CardId,
  position: DockPosition = "side",
  stamp?: Stamp,
): DockResult | undefined {
  if (!selectDockable(tree, cardId)) return undefined;
  const target = selectNode(tree, cardId);
  if (!target) return undefined;

  const otherPos: DockPosition = position === "side" ? "bottom" : "side";
  let nextTree = removeDockLink(tree, cardId, otherPos);

  const dId = dockCardId(position);
  const dockCard = nextTree.children.find((c) => c.id === dId && c.type === DOCK_TYPE);
  const now = new Date();
  const existing = dockCard?.children.find((c) => linkTargetId(c) === cardId);
  const linkNode = existing ?? createDockLink(cardId, target.title, now, stamp);
  const linkId = linkNode.id;

  if (!dockCard) {
    const newDockCard: CardNode = {
      ...createDockCard(position, now, stamp),
      data: { layout: "tabs", layoutOptions: { active: linkId } },
      children: [linkNode],
    };
    nextTree = {
      ...nextTree,
      children: [...nextTree.children, newDockCard],
    };
  } else {
    const newChildren = existing ? dockCard.children : [...dockCard.children, linkNode];
    const prevOptions =
      (dockCard.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions ?? {};
    const updatedDock: CardNode = touched(
      {
        ...dockCard,
        data: {
          ...(dockCard.data as object),
          layout: "tabs",
          layoutOptions: { ...prevOptions, active: linkId },
        },
        children: newChildren,
      },
      stamp ?? { at: now.toISOString(), by: "local" },
    );
    nextTree = {
      ...nextTree,
      children: nextTree.children.map((c) => (c.id === dId ? updatedDock : c)),
    };
  }

  return { tree: nextTree, dockCardId: dId, linkId };
}

/** Removes a dock link for `cardId` (or the active tab if omitted) from `position`. */
export function removeDockLink(
  tree: CardNode,
  cardId?: CardId,
  position: DockPosition = "side",
): CardNode {
  const dId = dockCardId(position);
  const dockCard = tree.children.find((c) => c.id === dId && c.type === DOCK_TYPE);
  if (!dockCard) return tree;

  const links = dockCard.children;
  let targetIndex = -1;
  if (cardId !== undefined) {
    targetIndex = links.findIndex((c) => c.id === cardId || linkTargetId(c) === cardId);
  } else {
    const active = (dockCard.data as { layoutOptions?: CardLayoutOptions } | undefined)
      ?.layoutOptions?.active;
    targetIndex = links.findIndex((c) => c.id === active);
    if (targetIndex === -1 && links.length > 0) targetIndex = 0;
  }

  if (targetIndex === -1) return tree;

  const remaining = links.filter((_, i) => i !== targetIndex);
  if (remaining.length === 0) {
    return {
      ...tree,
      children: tree.children.filter((c) => c.id !== dId),
    };
  }

  const active = (dockCard.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions
    ?.active;
  const removedLink = links[targetIndex];
  let nextActive = active;
  if (removedLink && active === removedLink.id) {
    const nextIndex = Math.min(targetIndex, remaining.length - 1);
    const nextItem = remaining[nextIndex];
    if (nextItem) nextActive = nextItem.id;
  }

  const prevOptions =
    (dockCard.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions ?? {};
  const updatedDock: CardNode = {
    ...dockCard,
    data: {
      ...(dockCard.data as object),
      layoutOptions: { ...prevOptions, active: nextActive },
    },
    children: remaining,
  };

  return {
    ...tree,
    children: tree.children.map((c) => (c.id === dId ? updatedDock : c)),
  };
}

/** Activates tab for `cardId` in `position`; the same tree when that tab shows already. */
export function activateDockTabInTree(
  tree: CardNode,
  cardId: CardId,
  position?: DockPosition,
): CardNode {
  const pos: DockPosition =
    position ??
    (selectDockNode(tree, "side")?.children.some(
      (c) => c.id === cardId || linkTargetId(c) === cardId,
    )
      ? "side"
      : "bottom");

  const dId = dockCardId(pos);
  const dockCard = tree.children.find((c) => c.id === dId && c.type === DOCK_TYPE);
  if (!dockCard) return tree;

  const link = dockCard.children.find((c) => c.id === cardId || linkTargetId(c) === cardId);
  if (!link) return tree;

  const prevOptions =
    (dockCard.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions ?? {};
  if (prevOptions.active === link.id) return tree;
  const updatedDock: CardNode = {
    ...dockCard,
    data: {
      ...(dockCard.data as object),
      layoutOptions: { ...prevOptions, active: link.id },
    },
  };

  return {
    ...tree,
    children: tree.children.map((c) => (c.id === dId ? updatedDock : c)),
  };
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
 * and a slot that gets a tab in `upserts` has its dock card.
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
    const wanted = upserts.some((r) => r.parentId === id) && !upserts.some((r) => r.id === id);
    if (!wanted || selectNode(next, id)) continue;
    next = { ...next, children: [...next.children, createDockCard(position, new Date(), stamp)] };
  }
  return { tree: next, deletes: rest };
}

/**
 * Prunes any dock links whose targets are no longer dockable in `tree`; an active link pruned
 * passes the tab to its right neighbour, else its left (spec 05-shell §1.4).
 */
export function pruneDockTree(tree: CardNode): CardNode {
  let changed = false;
  const newChildren: CardNode[] = [];
  for (const child of tree.children) {
    if (child.type !== DOCK_TYPE) {
      newChildren.push(child);
      continue;
    }
    const validLinks = child.children.filter((l) => {
      const target = linkTargetId(l);
      return (
        target !== undefined &&
        selectNode(tree, target) !== undefined &&
        selectDockable(tree, target)
      );
    });
    if (validLinks.length === child.children.length) {
      newChildren.push(child);
      continue;
    }
    changed = true;
    if (validLinks.length === 0) continue;
    const active = (child.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions
      ?.active;
    const at = child.children.findIndex((l) => l.id === active);
    const stillActive = validLinks.find((l) => l.id === active);
    const right = child.children.slice(at + 1).find((l) => validLinks.includes(l));
    const left = child.children
      .slice(0, Math.max(at, 0))
      .reverse()
      .find((l) => validLinks.includes(l));
    const nextActive = stillActive ? active : (right ?? left ?? validLinks[0])?.id;
    const prevOptions =
      (child.data as { layoutOptions?: CardLayoutOptions } | undefined)?.layoutOptions ?? {};
    newChildren.push({
      ...child,
      data: {
        ...(child.data as object),
        layoutOptions: { ...prevOptions, active: nextActive },
      },
      children: validLinks,
    });
  }

  if (!changed) return tree;
  return { ...tree, children: newChildren };
}
