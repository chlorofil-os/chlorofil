/**
 * A dock's state for its components (spec 05-shell §1.4). Which card, the size, the save and Undock
 * are the controller's (dockController.ts).
 */
import { createEffect, createMemo, onCleanup, untrack } from "solid-js";
import {
  type CardNode,
  type DockPosition,
  liveChildren,
  selectDisplayNumber,
  selectDockNode,
  selectDockSlot,
  selectNode,
} from "@/core";
import { useControllerSnapshot, useWorkspace } from "@/bindings/solid";
import {
  type DockController,
  dockedKey,
  dockFrameHeight,
  dockFrameWidth,
  type DockSnapshot,
} from "@/shell-common/dockController";
import { attachDockResize } from "@/shell-common/dockResize";
import type { SolidShell } from "./shell";

interface DockState {
  readonly snapshot: DockSnapshot;
  /** The card shown in the dock (`data-docked-card`), undefined when closed. */
  readonly dockedId: string | undefined;
  /** The dock card (with more than one tab) or the docked card itself; undefined: no dock shows. */
  readonly node: CardNode | undefined;
  readonly number: string;
  readonly below: boolean;
  /** The frame's inline width. */
  readonly width: string;
  /** The frame's inline height. */
  readonly height: string;
}

/** The state of `controller`, by default the side dock's. */
export function useDock(shell: SolidShell, controller: DockController = shell.dock): DockState {
  const snapshot = useControllerSnapshot(controller);
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const docked = createMemo(() => {
    const id = snapshot().cardId;
    return id === undefined ? undefined : selectNode(tree(), id);
  });
  const node = createMemo(() => {
    const shown = docked();
    if (!shown) return undefined;
    const dockNode = selectDockNode(tree(), snapshot().position);
    return dockNode && liveChildren(dockNode).length > 1 ? dockNode : shown;
  });
  const number = createMemo(() => {
    const n = node();
    return n ? selectDisplayNumber(tree(), n.id) : "";
  });
  const below = createMemo(() => snapshot().position === "bottom");
  const width = createMemo(() => dockFrameWidth(snapshot().width, snapshot().overlay));
  const height = createMemo(() => dockFrameHeight(snapshot().height));
  return {
    get snapshot() {
      return snapshot();
    },
    get dockedId() {
      return docked()?.id;
    },
    get node() {
      return node();
    },
    get number() {
      return number();
    },
    get below() {
      return below();
    },
    get width() {
      return width();
    },
    get height() {
      return height();
    },
  };
}

/**
 * The dock slot holding card `id`, across both docks and every tab: a grid draws any docked child
 * as a placeholder tile.
 */
export function useDockSlots(shell: SolidShell): (id: string) => DockPosition | undefined {
  const key = useWorkspace(shell.context.store, dockedKey);
  return (id: string) => {
    key();
    return selectDockSlot(shell.context.store.getState(), id);
  };
}

/** The dock's size handle on `el` while it is rendered. */
export function useDockResize(
  controller: DockController,
  el: () => HTMLElement | undefined,
  position: DockPosition,
): void {
  createEffect(() => {
    const handle = el();
    if (handle) onCleanup(untrack(() => attachDockResize(controller, handle, position)));
  });
}
