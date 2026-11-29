import type { CardNode } from "@/core";
import type { DropAxis } from "@/shell-common/drop";
import { useCardTypesRevision, useControllerSelect, useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { useContextMenuTriggers } from "@/components/useLongPress";
import { dangerRing, nestRing, trashRing } from "@/shell-common/classes";
import { dropMark } from "@/shell-common/dragController";

/** The nest target of a drag (spec 03-views §4), shared with the Web Components shell. */
export const NEST_RING = nestRing;

/** The `danger` ring of a drop on the trash (DS §3.11), on a frame that is already positioned. */
export const DANGER_RING = dangerRing;

/** A drop on the trash (DS §3.11): the `danger` ring; the tile adds the `danger` tint. */
export const TRASH_RING = trashRing;

/**
 * What a thumbnail or icon tile needs to be a drag source, a drop target and a card-menu opener
 * (spec 03-views §4, 05-shell §3): whether the card is a drag source (`checkCall` lets it move or
 * copy, decision 95; re-read on every store change and type registration), the context-menu
 * triggers, whether it is the card being dragged, the nest target or the trash a drop would move
 * the dragged card to, and the drag handlers for the card, its edge zones split along `axis` (`y`
 * for rows).
 */
export function useTileDrag(node: CardNode, actions: CardActions, axis: DropAxis = "x") {
  const { drag } = actions;
  useCardTypesRevision();
  const movable = useWorkspace(() => drag.canDrag(node.id));
  const menuTriggers = useContextMenuTriggers((opener, at) =>
    actions.openMenu({ cardId: node.id, opener, trigger: "context", ...(at ? { at } : {}) }),
  );
  const dragging = useControllerSelect(drag, (now) => now.source === node.id);
  const mark = useControllerSelect(drag, (now) => dropMark(now, node.id));
  return {
    movable,
    menuTriggers,
    dragging,
    nesting: mark === "nest",
    trashing: mark === "trash",
    source: drag.sourceProps(node.id),
    target: drag.tileProps(node.id, axis),
  };
}
