/**
 * The Vue shell's stage (spec 05-shell §1.1, §2.1), for `Stage.vue`: the stage controller's
 * snapshot (the card shown, the zoom) through the Vue controller composables (decision 232), the
 * card's node and number, and the controller's `settle` once Vue has rendered a focus change:
 * the new body scrolls to its top and keyboard focus goes to the tile of the card just left, else
 * to the stage heading. The first render of a zoom mounts only the child tiles that paint
 * (spec 05-shell §10, `firstRenderTiles`), the rest once that frame has painted. Which card shows
 * and where focus goes are the controller's.
 */
import { computed, type ComputedRef, onScopeDispose, type Ref, ref, watch } from "vue";
import { type CardNode, selectDisplayNumber, selectNode } from "@/core";
import { useControllerSnapshot, useWorkspace } from "@/bindings/vue";
import { zoomMotion } from "@/shell-common/classes";
import {
  firstPaintTiles,
  firstRenderTiles,
  focusStageHeading,
  focusWhenShown,
  tileSelector,
} from "@/shell-common/stageHeading";
import type { VueShell } from "./shell";

/** What the stage renders. */
export interface StageState {
  /** The focused card, the root when it is gone. */
  readonly node: ComputedRef<CardNode>;
  /** Its hierarchical number. */
  readonly number: ComputedRef<string>;
  /** The body's zoom animation classes for the last focus change, "" for none. */
  readonly zoomClass: ComputedRef<string>;
  /** How many of the card's child tiles its grid mounts now: all but in a zoom's first render. */
  readonly tileLimit: Readonly<Ref<number>>;
}

/** The stage of `shell`; `main` and `body` are the rendered frame and its body. */
export function useStage(
  shell: VueShell,
  main: Readonly<Ref<HTMLElement | null | undefined>>,
  body: Readonly<Ref<HTMLElement | null | undefined>>,
): StageState {
  const { stage } = shell;
  const snapshot = useControllerSnapshot(stage);
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const node = computed(() => selectNode(tree.value, snapshot.value.focusId) ?? tree.value);
  const number = computed(() => selectDisplayNumber(tree.value, node.value.id));
  const zoomClass = computed(() => {
    const { zoom } = snapshot.value;
    return zoom ? zoomMotion[zoom] : "";
  });
  const tileLimit = ref(Number.POSITIVE_INFINITY);
  let lift = 0;
  watch(
    () => snapshot.value.focusId,
    () => {
      cancelAnimationFrame(lift);
      tileLimit.value = firstRenderTiles(
        tree.value,
        node.value,
        snapshot.value.left,
        firstPaintTiles(window.innerWidth, window.innerHeight),
      );
    },
    { flush: "pre" },
  );
  onScopeDispose(() => cancelAnimationFrame(lift));
  watch(
    () => snapshot.value.focusId,
    () => {
      lift = requestAnimationFrame(() => {
        lift = requestAnimationFrame(() => {
          tileLimit.value = Number.POSITIVE_INFINITY;
        });
      });
      stage.settle({
        toTop: () => body.value?.scrollTo({ top: 0 }),
        toHeading: () => focusStageHeading(),
        toTile: (target, current) => {
          const frame = main.value;
          if (!frame) {
            focusStageHeading();
            return;
          }
          const find = (id: string) => frame.querySelector<HTMLElement>(tileSelector(id, "any"));
          focusWhenShown(frame, () => find(target.left) ?? find(target.thumbnail), {
            current,
            fallback: () => focusStageHeading(),
          });
        },
      });
    },
    { flush: "post" },
  );
  return { node, number, zoomClass, tileLimit };
}
