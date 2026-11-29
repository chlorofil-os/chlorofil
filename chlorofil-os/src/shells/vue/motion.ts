/**
 * Card move motion in the Vue shell (decisions 190, 197, spec 05-shell §6.3), as the React
 * shell's `useCardMotion` and `useExitCopy`: shell-common/cardMotion.ts on the stage frame, the
 * dock frame and the panel trees (their tiles, icon cells, preview rows and layout items glide,
 * appear and leave), and the exit copy a leaving tile holds. Framework-free motion; these only
 * attach it to the elements Vue renders.
 */
import { onBeforeUnmount, onScopeDispose, type Ref, watch } from "vue";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";

/**
 * Card move motion inside the element of `el` while it is mounted, following the element when it
 * mounts later or changes; `scope` is what a change of is not a move (default: the element's
 * `data-chlorofil-card`).
 */
export function useCardMotion(el: Readonly<Ref<HTMLElement | null>>, scope?: () => string): void {
  let stop: (() => void) | undefined;
  watch(
    el,
    (now) => {
      stop?.();
      stop = now ? cardMotion(now, scope ? { scope } : {}) : undefined;
    },
    { immediate: true, flush: "post" },
  );
  onScopeDispose(() => {
    stop?.();
    stop = undefined;
  });
}

/**
 * Holds the exit copy of the tile in `el` as its component unmounts (decision 197,
 * shell-common/cardMotion.ts `holdExit`): before Vue removes the element and its views unmount,
 * so the copy shows the tile as it was.
 */
export function useExitCopy(el: Readonly<Ref<HTMLElement | null>>): void {
  onBeforeUnmount(() => {
    const tile = el.value;
    if (tile?.isConnected) holdExit(tile);
  });
}
