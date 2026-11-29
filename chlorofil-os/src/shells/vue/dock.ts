/**
 * The Vue shell's dock (spec 05-shell §1.4, decision 239), for `DockedCard.vue`, `DockedTile.vue`
 * and the layout bodies: a dock controller's snapshot (which card, slot, size, beside or over the
 * stage) through the Vue controller composables (decision 232) with the docked card's node and
 * number, and the resize handle on shell-common's `attachResizeHandle`. Which card, the size, the
 * save and Undock are the controller's (shell-common/dockController.ts).
 */
import { computed, type ComputedRef, onBeforeUnmount, type Ref, watch } from "vue";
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
import { useControllerSnapshot, useWorkspace } from "@/bindings/vue";
import {
  type DockController,
  dockedKey,
  dockFrameHeight,
  dockFrameWidth,
  type DockSnapshot,
} from "@/shell-common/dockController";
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import type { VueShell } from "./shell";

/** What a dock's frame renders. */
export interface DockState {
  readonly snapshot: Readonly<Ref<DockSnapshot>>;
  /** The active card ID shown in the dock (`data-docked-card`), undefined when closed. */
  readonly dockedId: ComputedRef<string | undefined>;
  /** The dock card (when > 1 tabs) or the docked card itself; undefined: no dock shows. */
  readonly node: ComputedRef<CardNode | undefined>;
  readonly number: ComputedRef<string>;
  readonly below: ComputedRef<boolean>;
  /** The frame's inline width (`dockFrameWidth`). */
  readonly width: ComputedRef<string>;
  /** The frame's inline height (`dockFrameHeight`). */
  readonly height: ComputedRef<string>;
}

/** `controller` (default `shell.dock`) of `shell`. */
export function useDock(shell: VueShell, controller: DockController = shell.dock): DockState {
  const snapshot = useControllerSnapshot(controller);
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const docked = computed(() => {
    const id = snapshot.value.cardId;
    return id === undefined ? undefined : selectNode(tree.value, id);
  });
  const node = computed(() => {
    const shown = docked.value;
    if (!shown) return undefined;
    const dockNode = selectDockNode(tree.value, snapshot.value.position);
    return dockNode && liveChildren(dockNode).length > 1 ? dockNode : shown;
  });
  return {
    snapshot,
    dockedId: computed(() => docked.value?.id),
    node,
    number: computed(() => (node.value ? selectDisplayNumber(tree.value, node.value.id) : "")),
    below: computed(() => snapshot.value.position === "bottom"),
    width: computed(() => dockFrameWidth(snapshot.value.width, snapshot.value.overlay)),
    height: computed(() => dockFrameHeight(snapshot.value.height)),
  };
}

/**
 * The dock slot holding card `id`, across both docks and every tab of their dock cards (decision
 * 247): a grid draws any docked child as a placeholder tile.
 */
export function useDockSlots(shell: VueShell): (id: string) => DockPosition | undefined {
  const key = useWorkspace(shell.context.store, dockedKey);
  return (id: string) => {
    void key.value;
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
  el: Readonly<Ref<HTMLElement | null>>,
  position: DockPosition,
): void {
  const below = position === "bottom";
  let detach: (() => void) | undefined;
  watch(
    el,
    (handle) => {
      detach?.();
      detach = handle
        ? attachResizeHandle(handle, {
            range: below ? DOCK_HEIGHT : DOCK_WIDTH,
            edge: below ? "top" : "left",
            width: () => (below ? controller.snapshot().height : controller.snapshot().width),
            draft: below ? controller.draftHeight : controller.draftWidth,
            commit: below ? controller.commitHeight : controller.commitWidth,
          })
        : undefined;
    },
    { flush: "post", immediate: true },
  );
  onBeforeUnmount(() => detach?.());
}
