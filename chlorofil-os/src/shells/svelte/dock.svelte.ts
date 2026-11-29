/**
 * The Svelte shell's dock (spec 05-shell §1.4, decision 239), for `DockedCard.svelte`,
 * `DockedTile.svelte` and the layout bodies: a dock controller's snapshot (which card, slot, size,
 * beside or over the stage) through the Svelte binding (decision 233) with the docked card's node
 * and number, and the resize handle on shell-common's `attachResizeHandle`. Which card, the size,
 * the save and Undock are the controller's (shell-common/dockController.ts).
 */
import { untrack } from "svelte";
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
import { controllerState } from "@/bindings/svelte";
import {
  type DockController,
  dockedKey,
  dockFrameHeight,
  dockFrameWidth,
  type DockSnapshot,
} from "@/shell-common/dockController";
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import { workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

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
export function useDock(shell: SvelteShell, controller: DockController = shell.dock): DockState {
  const snapshot = controllerState(controller);
  const tree = workspaceCurrent(shell.context.store, (state) => state.tree);
  const docked = $derived.by(() => {
    const id = snapshot.current.cardId;
    return id === undefined ? undefined : selectNode(tree.current, id);
  });
  const node = $derived.by(() => {
    if (!docked) return undefined;
    const dockNode = selectDockNode(tree.current, snapshot.current.position);
    return dockNode && liveChildren(dockNode).length > 1 ? dockNode : docked;
  });
  const number = $derived(node ? selectDisplayNumber(tree.current, node.id) : "");
  const below = $derived(snapshot.current.position === "bottom");
  const width = $derived(dockFrameWidth(snapshot.current.width, snapshot.current.overlay));
  const height = $derived(dockFrameHeight(snapshot.current.height));
  return {
    get snapshot() {
      return snapshot.current;
    },
    get dockedId() {
      return docked?.id;
    },
    get node() {
      return node;
    },
    get number() {
      return number;
    },
    get below() {
      return below;
    },
    get width() {
      return width;
    },
    get height() {
      return height;
    },
  };
}

/**
 * The dock slot holding card `id`, across both docks and every tab of their dock cards (decision
 * 247): a grid draws any docked child as a placeholder tile.
 */
export function useDockSlots(shell: SvelteShell): (id: string) => DockPosition | undefined {
  const key = workspaceCurrent(shell.context.store, dockedKey);
  return (id: string) => {
    void key.current;
    return selectDockSlot(shell.context.store.getState(), id);
  };
}

/**
 * The dock's size handle `el` gives: shell-common's `attachResizeHandle` while it is rendered
 * (drag preview through the controller's draft, one `ui.dock.setWidth` or `ui.dock.setHeight` on
 * release, arrows, Home / End, double click resets).
 */
export function useDockResize(
  controller: DockController,
  el: () => HTMLElement | undefined,
  position: DockPosition,
): void {
  const below = position === "bottom";
  $effect(() => {
    const handle = el();
    if (!handle) return;
    return untrack(() =>
      attachResizeHandle(handle, {
        range: below ? DOCK_HEIGHT : DOCK_WIDTH,
        edge: below ? "top" : "left",
        width: () => (below ? controller.snapshot().height : controller.snapshot().width),
        draft: below ? controller.draftHeight : controller.draftWidth,
        commit: below ? controller.commitHeight : controller.commitWidth,
      }),
    );
  });
}
