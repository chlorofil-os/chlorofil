/**
 * The dock of the Web Components shell (spec 05-shell §1.4): the docked card, or the slot's dock
 * card while that has more than one tab, as a `<chlorofil-card dock>`, sized to the device's width
 * (side) or height (bottom). At ≥ 1024px the side dock sits beside the stage; narrower it overlays
 * the stage card's body at the right edge. The bottom dock is a full-width row under its container,
 * never an overlay.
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

/** The dock: its card element, and where it goes in the layout. */
export interface DockPart extends Part<ChlorofilCard> {
  /**
   * Appended to `row` (the container beside or below the stage), or for a narrow side dock into
   * `stage`'s `overlay` slot. Call after every re-arrangement.
   */
  readonly place: (row: HTMLElement, stage: ChlorofilCard) => void;
}

/**
 * `setUp` gives the card element the workspace's properties before it renders. The card's `<aside>`
 * has the place and the size (`dockPlace`); the card element and its holder take no box of their
 * own. The resize handle sits in the card's `resize` slot; each resize is saved once, on release,
 * through `controller`.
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
    slot: "resize",
    class: below ? dockResizeHandleTop : dockResizeHandle,
  });
  card.className = "contents";
  card.append(handle);
  const frame = h("div", { class: "contents" }, card);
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
    card.dockPlace = below
      ? { at: "below", size: dockFrameHeight(height) }
      : { at: inOverlay ? "overlay" : "beside", size: dockFrameWidth(width, inOverlay) };
    if (inOverlay) frame.slot = "overlay";
    else frame.removeAttribute("slot");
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
