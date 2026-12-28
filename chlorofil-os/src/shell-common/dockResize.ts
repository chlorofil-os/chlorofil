/** The dock's size handle. */
import { DOCK_HEIGHT, DOCK_WIDTH, type DockPosition } from "@/core";
import type { Stop } from "./controller";
import type { DockController } from "./dockController";
import { attachResizeHandle } from "./resizeHandle";

/** Makes `handle` resize the dock at `position`: a drag previews, the release saves once. */
export function attachDockResize(
  controller: DockController,
  handle: HTMLElement,
  position: DockPosition,
): Stop {
  const below = position === "bottom";
  return attachResizeHandle(handle, {
    range: below ? DOCK_HEIGHT : DOCK_WIDTH,
    edge: below ? "top" : "left",
    width: () => controller.snapshot()[below ? "height" : "width"],
    draft: below ? controller.draftHeight : controller.draftWidth,
    commit: below ? controller.commitHeight : controller.commitWidth,
  });
}
