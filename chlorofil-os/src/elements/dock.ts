/**
 * The dock of the Web Components shell (spec 05-shell §1.4, plan decisions 90, 93, 94, 123, 239):
 * the card in `ui.dockedCardId` (or `ui.bottomDockedCardId` when `controller.snapshot().position`
 * is `"bottom"`) as a `<chlorofil-card dock>` (its full frame in the dock's form: H2, toolbar,
 * Undock, its full view, a container's children in one column), sized to the device's
 * `ui.dockWidth` (side, 360px at first, left-edge handle, `ui.dock.setWidth`) or `ui.dockHeight`
 * (bottom, 280px at first, top-edge handle, `ui.dock.setHeight`). What it shows is the dock
 * controller's snapshot (shell-common/dockController.ts). At ≥ 1024px the side dock sits beside the
 * stage card (`cards`) or stage area (`classic`); narrower it overlays the stage card's body at the
 * right edge (the stage's `overlay` slot). The bottom dock is a full-width row under its container
 * and never an overlay. Nothing shows while nothing is docked.
 */
import { DOCK_HEIGHT, DOCK_WIDTH, liveChildren, selectDockNode } from "@/core";
import { dockResizeHandle, dockResizeHandleTop } from "@/shell-common/classes";
import {
  type DockController,
  dockFrameHeight,
  dockFrameWidth,
} from "@/shell-common/dockController";
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import type { ShellConfig } from "@/shell-common/strings";
import { CARD_TAG, ChlorofilCard } from "./card";
import { h } from "@/shell-common/dom";
import type { Part } from "./panel";

/** Beside the stage (≥ 1024px), over the stage's body below its title bar (narrower), or below. */
const FRAME = {
  beside: "relative flex shrink-0",
  overlay: "absolute inset-y-2 right-2 z-40 flex",
  below: "relative flex w-full shrink-0",
} as const;

/** The card element inside the frame, per placement. */
const CARD = {
  beside: "block min-w-0 flex-1 rounded-lg shadow-sm",
  overlay: "block min-w-0 flex-1 rounded-lg shadow-lg",
  below: "block min-h-0 min-w-0 flex-1 rounded-lg shadow-sm",
} as const;

/** The dock: its card element, and where it goes in the layout. */
export interface DockPart extends Part<ChlorofilCard> {
  /**
   * Where the dock goes in the current layout: appended to `row` (the container beside or below
   * the stage), or for a narrow side dock into `stage`'s `overlay` slot. Call after every
   * re-arrangement.
   */
  readonly place: (row: HTMLElement, stage: ChlorofilCard) => void;
}

/**
 * The dock part; `setUp` gives the card element the workspace's properties (store, registry,
 * icons, wording, titles, actions, drag state, bridges) before it renders. The resize handle is a
 * vertical `separator` (side) or horizontal `separator` (bottom) with shell-common's
 * `attachResizeHandle` (drag preview, one save on release, arrows, Home / End, double click
 * resets); each save calls `ui.dock.setWidth` or `ui.dock.setHeight` clamped to `DOCK_WIDTH` or
 * `DOCK_HEIGHT`, through `controller`.
 */
export function dockPart(
  controller: DockController,
  config: ShellConfig,
  setUp: (card: ChlorofilCard) => void,
): DockPart {
  const below = controller.snapshot().position === "bottom";
  const range = below ? DOCK_HEIGHT : DOCK_WIDTH;
  const card = document.createElement(CARD_TAG);
  if (!(card instanceof ChlorofilCard)) throw new Error(`<${CARD_TAG}> is not defined`);
  card.setAttribute("dock", below ? "bottom" : "side");
  setUp(card);
  const store = card.store;
  const handle = h("div", {
    role: "separator",
    "aria-orientation": below ? "horizontal" : "vertical",
    "aria-label": config.strings.resizeDock,
    "aria-valuemin": String(range.min),
    "aria-valuemax": String(range.max),
    tabindex: "0",
    "data-dock-resize": "",
    class: below ? dockResizeHandleTop : dockResizeHandle,
  });
  const frame = h("div", {}, handle, card);
  let row: HTMLElement | null = null;
  let stage: ChlorofilCard | null = null;
  const draw = () => {
    const { cardId, width, height, overlay, position } = controller.snapshot();
    if (cardId === undefined) {
      frame.remove();
      return;
    }
    const tree = store?.getState().tree;
    const dockNode = tree ? selectDockNode(tree, position) : undefined;
    const targetId = dockNode && liveChildren(dockNode).length > 1 ? dockNode.id : cardId;
    if (card.getAttribute("card-id") !== targetId) card.setAttribute("card-id", targetId);
    if (card.getAttribute("dock-card-id") !== cardId) card.setAttribute("dock-card-id", cardId);
    const inOverlay = !below && overlay;
    const parent = inOverlay ? stage : row;
    frame.className = below ? FRAME.below : inOverlay ? FRAME.overlay : FRAME.beside;
    card.className = below ? CARD.below : inOverlay ? CARD.overlay : CARD.beside;
    if (inOverlay) frame.slot = "overlay";
    else frame.removeAttribute("slot");
    if (below) frame.style.height = dockFrameHeight(height);
    else frame.style.width = dockFrameWidth(width, inOverlay);
    handle.setAttribute("aria-valuenow", String(below ? height : width));
    if (parent && frame.parentElement !== parent) parent.append(frame);
  };
  const detach = attachResizeHandle(handle, {
    range,
    edge: below ? "top" : "left",
    width: () => (below ? controller.snapshot().height : controller.snapshot().width),
    draft: below ? controller.draftHeight : controller.draftWidth,
    commit: below ? controller.commitHeight : controller.commitWidth,
  });
  const offController = controller.subscribe(draw);
  const offStore = store?.subscribe(draw);
  return {
    element: card,
    place: (nextRow, nextStage) => {
      row = nextRow;
      stage = nextStage;
      draw();
    },
    dispose: () => {
      offStore?.();
      offController();
      detach();
      frame.remove();
    },
  };
}
