import type { CardNode } from "@/core";
import type { DropAxis } from "@/shell-common/drop";
import { useCardTypesRevision, useControllerSelect, useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { dropMark } from "@/shell-common/dragController";

/**
 * What a tile needs to be a drag source and a drop target (spec 03-views §4): whether the card may
 * be dragged now (re-read on every store change and type registration), its state in the running
 * drag, and the handlers; the edge zones split along `axis` (`y` for rows).
 */
export function useTileDrag(node: CardNode, actions: CardActions, axis: DropAxis = "x") {
  const { drag } = actions;
  useCardTypesRevision();
  const movable = useWorkspace(() => drag.canDrag(node.id));
  const dragging = useControllerSelect(drag, (now) => now.source === node.id);
  const mark = useControllerSelect(drag, (now) => dropMark(now, node.id));
  return {
    movable,
    dragging,
    nesting: mark === "nest",
    trashing: mark === "trash",
    source: drag.sourceProps(node.id),
    target: drag.tileProps(node.id, axis),
  };
}
