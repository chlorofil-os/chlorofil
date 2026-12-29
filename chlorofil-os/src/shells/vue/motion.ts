/** Attaches the shared card motion (cardMotion.ts) to the elements Vue renders. */
import { onBeforeUnmount, onScopeDispose, type Ref, watch } from "vue";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";

/**
 * Card move motion inside the element of `el`, following the element when it mounts later or
 * changes; a change of `scope` is not a move (default: the element's `data-chlorofil-card`).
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
 * Holds the exit copy of the tile in `el` as its component unmounts: before Vue removes the element
 * and its views unmount, so the copy shows the tile as it was.
 */
export function useExitCopy(el: Readonly<Ref<HTMLElement | null>>): void {
  onBeforeUnmount(() => {
    const tile = el.value;
    if (tile?.isConnected) holdExit(tile);
  });
}
