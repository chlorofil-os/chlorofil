/**
 * A child's Open control in a thumbnail (spec 05-shell §6.1, 03-views §4, decision 189): what an
 * icon tile and a preview row share.
 */
import type { DragEvent } from "react";
import { type CardNode, selectSummary, type WorkspaceState } from "@/core";
import { useIsDocked, useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { cn } from "@/lib/cn";
import { childDangerRing, childNestRing, dragSourceFade } from "@/shell-common/classes";
import { openRefusal } from "@/shell-common/controls";
import type { DropAxis } from "@/shell-common/drop";
import { useCardMenuTriggers } from "@/components/useLongPress";
import { iconTooltip, shownNumber } from "@/shell-common/strings";
import { useTileDrag } from "./useTileDrag";

/**
 * Stops a drag started on the docked card's icon or row, so it drags nothing (spec 03-views §4).
 */
function cancelDrag(e: DragEvent<HTMLElement>) {
  e.stopPropagation();
  e.preventDefault();
}

/**
 * What a child's Open control in a thumbnail needs (spec 05-shell §6.1, 03-views §4): the shown
 * number, its summary, why Open is refused (null when allowed), the frame's drag wiring and state
 * (the docked card's frame is a drop target only) and the Open button's props, named "Open <number>
 * <title> <badge>". `axis`: `x` for an icon cell, `y` for a preview row, whose tooltip is the title.
 */
export function useChildOpener(
  node: CardNode,
  number: string,
  actions: CardActions,
  axis: DropAxis = "x",
) {
  const shown = shownNumber(actions.config, node, number);
  const { open } = actions.config.strings;
  const summary = useWorkspace((state: WorkspaceState) => selectSummary(state.tree, node.id));
  const badgeText = summary.badge === undefined ? "" : String(summary.badge.value);
  const label = [open, shown, node.title, badgeText].filter(Boolean).join(" ");
  const openWhy = openRefusal(node, actions.reason);
  const menuTriggers = useCardMenuTriggers(node.id, actions);
  const { movable, dragging, nesting, trashing, source, target } = useTileDrag(node, actions, axis);
  const docked = useIsDocked(node.id);
  const draggable = movable && !docked;
  return {
    shown,
    summary,
    openWhy,
    trashing,
    frame: {
      draggable,
      ...(draggable ? source : {}),
      ...(docked ? { onDragStart: cancelDrag } : {}),
      ...target,
    },
    frameState: cn(
      dragging && dragSourceFade,
      nesting && childNestRing,
      trashing && cn("relative", childDangerRing),
    ),
    button: {
      type: "button",
      "data-chlorofil-card": node.id,
      "aria-label": label,
      "aria-disabled": openWhy !== null ? "true" : undefined,
      title: openWhy ?? (axis === "y" ? iconTooltip(shown, node.title) : undefined),
      "aria-description": openWhy ?? undefined,
      ...menuTriggers,
      onClick: (e: { stopPropagation: () => void }) => {
        e.stopPropagation();
        if (openWhy === null) actions.open(node.id);
      },
    },
  } as const;
}
