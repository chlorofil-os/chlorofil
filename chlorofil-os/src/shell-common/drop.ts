/**
 * The drop rules of card drag and drop (spec 03-views §4, plan decision 94), framework-free so
 * every shell can share them: the zone under the pointer, the registry call a drop makes, the
 * highlight it shows (the nest ring, the trash highlight or the reorder line) and whether it is
 * allowed. The event wiring lives in each shell (React: components/cardDrag).
 */
import {
  type CardId,
  type CardNode,
  type CommandRegistry,
  dockCardId,
  DOCK_TYPE,
  type JsonObject,
  liveChildren,
  selectNode,
  selectParent,
  TRASH_TYPE,
} from "@/core";

/** Where on a tile the pointer is: its left quarter, its right quarter, or its middle half. */
export type DropZone = "before" | "after" | "nest";

/**
 * What the pointer is over (spec 03-views §4): a thumbnail, icon or placeholder `tile` (edges
 * reorder, middle nests); a `crumb` (append, ring); the `stage` body (append, no ring: the empty
 * grid area); the `dock` body (append, ring; plan decision 94). The trash's tile, stage body and
 * dock body are one zone that soft-deletes; a crumb of the trash only appends.
 */
export type DropTarget = "tile" | "crumb" | "stage" | "dock";

/**
 * A card a drop would nest into: it shows the accent ring (spec 03-views §4); `trash` = the drop
 * moves the card to the trash, shown by the destructive highlight instead (DS §3.11).
 */
export interface NestTarget {
  readonly id: CardId;
  readonly trash?: true;
}

/** The registry call a drop makes, caller `ui`. */
export interface DropPlan {
  readonly tool:
    | "workspace.card.move"
    | "workspace.card.copy"
    | "workspace.card.trash"
    | "ui.card.dock";
  readonly args: JsonObject;
}

/**
 * The axis a tile's edge zones split along (spec 03-views §4): across (`x`: thumbnails, icon cells,
 * their left and right quarters) or down (`y`: list and table rows, their top and bottom quarters).
 */
export type DropAxis = "x" | "y";

/** The zone of a pointer at `at` along a box starting at `start`, `size` long (one axis). */
export function dropZone(at: number, start: number, size: number): DropZone {
  const x = size > 0 ? (at - start) / size : 0.5;
  return x < 0.25 ? "before" : x > 0.75 ? "after" : "nest";
}

/** The side of a sibling a reorder drop lands on. */
export type ReorderSide = "before" | "after";

/**
 * The side of card `id` a valid drop on `target` at `zone` lands beside, shown by the reorder line
 * (spec 03-views §4, decision 210): a tile's edge zone; none for its middle, a crumb, a body or the
 * trash (its whole tile soft-deletes).
 */
export function dropLine(
  tree: CardNode,
  id: CardId,
  target: DropTarget,
  zone: DropZone,
): ReorderSide | undefined {
  if (target !== "tile" || zone === "nest" || trashes(tree, id, target)) return undefined;
  return zone;
}

/** A box in viewport coordinates. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The reorder line's box and which way it runs. */
export interface LineBox extends Box {
  readonly orientation: "vertical" | "horizontal";
}

/** The reorder line's thickness in px (DS §3.11). */
export const LINE_PX = 2;

/** Whether `b` sits beside `a` in the same row (overlapping vertically, apart horizontally). */
function beside(a: Box, b: Box): boolean {
  const rows = b.top < a.top + a.height && a.top < b.top + b.height;
  return rows && (b.left >= a.left + a.width - 1 || b.left + b.width <= a.left + 1);
}

/** Whether `b` sits above or below `a` (overlapping horizontally, apart vertically). */
function stacked(a: Box, b: Box): boolean {
  const columns = b.left < a.left + a.width && a.left < b.left + b.width;
  return columns && (b.top >= a.top + a.height - 1 || b.top + b.height <= a.top + 1);
}

/**
 * Where the reorder line (spec 03-views §4, decision 210) of a drop on `side` of the item `box`
 * goes: centred in the gap between it and its neighbour on that side (`prev` / `next`, the
 * sibling items, if any), vertical between items laid out in a row, horizontal between stacked
 * ones, as long as the item across. Without a neighbour in the same row or column on that side the
 * line sits `gap` / 2 outside the item (the layout's column or row gap). Which way the items flow
 * comes from the neighbours; with none, from the zones' `axis`.
 */
export function reorderLineBox(
  box: Box,
  side: ReorderSide,
  near: { readonly prev?: Box | undefined; readonly next?: Box | undefined },
  gap: { readonly x: number; readonly y: number },
  axis: DropAxis,
): LineBox {
  const { prev, next } = near;
  const inRow =
    (prev && beside(box, prev)) || (next && beside(box, next))
      ? true
      : (prev && stacked(box, prev)) || (next && stacked(box, next))
        ? false
        : axis === "x";
  const other = side === "before" ? prev : next;
  if (inRow) {
    const partner = other && beside(box, other) ? other : undefined;
    const mid =
      side === "before"
        ? partner
          ? (partner.left + partner.width + box.left) / 2
          : box.left - gap.x / 2
        : partner
          ? (box.left + box.width + partner.left) / 2
          : box.left + box.width + gap.x / 2;
    return {
      left: mid - LINE_PX / 2,
      top: box.top,
      width: LINE_PX,
      height: box.height,
      orientation: "vertical",
    };
  }
  const partner = other && stacked(box, other) ? other : undefined;
  const mid =
    side === "before"
      ? partner
        ? (partner.top + partner.height + box.top) / 2
        : box.top - gap.y / 2
      : partner
        ? (box.top + box.height + partner.top) / 2
        : box.top + box.height + gap.y / 2;
  return {
    left: box.left,
    top: mid - LINE_PX / 2,
    width: box.width,
    height: LINE_PX,
    orientation: "horizontal",
  };
}

/** Whether a drop on `target` of card `id` is the trash's soft delete. */
function trashes(tree: CardNode, id: CardId, target: DropTarget): boolean {
  return target !== "crumb" && selectNode(tree, id)?.type === TRASH_TYPE;
}

/**
 * The call dropping `cardId` on `target` of card `id` makes at `zone` (only a `tile` reads it),
 * copying when `copy` (Alt held). A drop beside a tile lands in that tile's parent at the index
 * among its children after the dragged card has left them (a move) or with it still there (a
 * copy). A drop on a dock card docks the card in that slot (`ui.card.dock`, decision 247).
 * Undefined when the drop would change nothing, or is an Alt-drop on the trash or a dock.
 */
export function dropPlan(
  tree: CardNode,
  cardId: CardId,
  id: CardId,
  target: DropTarget,
  zone: DropZone,
  copy: boolean,
): DropPlan | undefined {
  if (trashes(tree, id, target)) {
    return copy ? undefined : { tool: "workspace.card.trash", args: { cardId } };
  }
  if (selectNode(tree, id)?.type === DOCK_TYPE) {
    if (copy) return undefined;
    const bottom = id === dockCardId("bottom");
    return { tool: "ui.card.dock", args: bottom ? { cardId, position: "bottom" } : { cardId } };
  }
  const tool = copy ? "workspace.card.copy" : "workspace.card.move";
  if (target !== "tile" || zone === "nest") return { tool, args: { cardId, newParentId: id } };
  const parent = selectParent(tree, id);
  if (!parent || (!copy && id === cardId)) return undefined;
  const live = liveChildren(parent);
  const siblings = copy ? live : live.filter((c) => c.id !== cardId);
  const index = siblings.findIndex((c) => c.id === id) + (zone === "after" ? 1 : 0);
  const from = selectParent(tree, cardId);
  const at = from && liveChildren(from).findIndex((c) => c.id === cardId);
  if (!copy && from?.id === parent.id && at === index) return undefined;
  return { tool, args: { cardId, newParentId: parent.id, index } };
}

/**
 * `plan` for the whole selection when the dragged card `cardId` is part of a multi-selection (spec
 * 03-views §3.3, decision 157): one call with `cardIds` instead of `cardId`; else `plan` itself
 * (docking takes one card: the dragged one).
 */
export function selectionPlan(
  plan: DropPlan | undefined,
  selection: readonly CardId[] | undefined,
  cardId: CardId,
): DropPlan | undefined {
  if (!plan || !selection || selection.length < 2 || !selection.includes(cardId)) return plan;
  if (plan.tool === "ui.card.dock") return plan;
  const { cardId: _single, ...rest } = plan.args;
  return { tool: plan.tool, args: { ...rest, cardIds: [...selection] } };
}

/** The highlight a valid drop on `target` of card `id` at `zone` shows, if any. */
export function dropRing(
  tree: CardNode,
  id: CardId,
  target: DropTarget,
  zone: DropZone,
): NestTarget | undefined {
  if (trashes(tree, id, target)) return { id, trash: true };
  if (target === "stage" || (target === "tile" && zone !== "nest")) return undefined;
  return { id };
}

/**
 * Whether `plan` may run: `checkCall` accepts it for caller `ui` (spec 03-views §4: the placement
 * rules, `controls.move` / `copy: "never"` included, are core's). A drop on the trash, a move
 * gesture, also needs a card that may change place at all (not `notMovable`); a card kept by its
 * parent or unable to leave it is still trashed. Anything else shows no-drop.
 */
export function dropAllowed(
  registry: CommandRegistry,
  plan: DropPlan | undefined,
): plan is DropPlan {
  if (!plan || registry.checkCall(plan.tool, plan.args, "ui") !== true) return false;
  if (plan.tool !== "workspace.card.trash") return true;
  const moves = registry.checkCall(
    "ui.movePicker.open",
    { cardId: plan.args["cardId"] ?? "" },
    "ui",
  );
  return moves === true || moves.code !== "notMovable";
}
