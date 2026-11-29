/**
 * The Solid shell's dock (spec 05-shell §1.4), for `DockedCard.tsx`, `DockedTile.tsx` and the
 * layout bodies: a dock controller's snapshot (which card, slot, size, beside or over the stage)
 * through the Solid binding (decision 234) with the docked card's node and number, and the resize
 * handle on shell-common's `attachResizeHandle`. Which card, the size, the save and Undock are
 * the controller's (shell-common/dockController.ts).
 */
import { createEffect, createMemo, onCleanup, untrack } from "solid-js";
import {
  type CardNode,
  DOCK_HEIGHT,
  DOCK_WIDTH,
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
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import type { SolidShell } from "./shell";

/** What a dock's frame renders. */
export interface DockState {
  readonly snapshot: DockSnapshot;
  /** The active card ID shown in the dock (`data-docked-card`), undefined when closed. */
  readonly dockedId: string | undefined;
  /** The dock card (when > 1 tabs) or the docked card itself; undefined: no dock shows. */
  readonly node: CardNode | undefined;
  readonly number: string;
  readonly below: boolean;
  /** The frame's inline width (`dockFrameWidth`). */
  readonly width: string;
  /** The frame's inline height (`dockFrameHeight`). */
  readonly height: string;
}

/** `controller` (default `shell.dock`) of `shell`. */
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
 * The dock slot holding card `id`, across both docks and every tab of their dock cards (decision
 * 247): a grid draws any docked child as a placeholder tile.
 */
export function useDockSlots(shell: SolidShell): (id: string) => DockPosition | undefined {
  const key = useWorkspace(shell.context.store, dockedKey);
  return (id: string) => {
    key();
    return selectDockSlot(shell.context.store.getState(), id);
  };
}

/**
 * The dock's size handle on `el`: shell-common's `attachResizeHandle` while it is rendered (drag
 * preview through the controller's draft, one `ui.dock.setWidth` or `ui.dock.setHeight` on
 * release, arrows, Home / End, double click resets).
 */
export function useDockResize(
  controller: DockController,
  el: () => HTMLElement | undefined,
  position: DockPosition,
): void {
  const below = position === "bottom";
  createEffect(() => {
    const handle = el();
    if (!handle) return;
    onCleanup(
      untrack(() =>
        attachResizeHandle(handle, {
          range: below ? DOCK_HEIGHT : DOCK_WIDTH,
          edge: below ? "top" : "left",
          width: () => (below ? controller.snapshot().height : controller.snapshot().width),
          draft: below ? controller.draftHeight : controller.draftWidth,
          commit: below ? controller.commitHeight : controller.commitWidth,
        }),
      ),
    );
  });
}
