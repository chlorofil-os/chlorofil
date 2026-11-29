/**
 * Card move motion in the Svelte shell (decisions 190, 197, spec 05-shell §6.3), as the React
 * shell's `useCardMotion` and `useExitCopy`: shell-common/cardMotion.ts on the stage frame, the
 * dock frame and the panel trees (their tiles, icon cells, preview rows and layout items glide,
 * appear and leave), and the exit copy a leaving tile holds. Framework-free motion; these only
 * attach it to the elements Svelte renders.
 */
import { onDestroy, untrack } from "svelte";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";

/**
 * Card move motion inside the element `el` gives while it is rendered, following the element when
 * it mounts later or changes; `scope` is what a change of is not a move (default: the element's
 * `data-chlorofil-card`).
 */
export function useCardMotion(el: () => HTMLElement | undefined, scope?: () => string): void {
  $effect(() => {
    const now = el();
    if (!now) return;
    return untrack(() => cardMotion(now, scope ? { scope } : {}));
  });
}

/**
 * Holds the exit copy of the tile `el` gives as its component is destroyed (decision 197,
 * shell-common/cardMotion.ts `holdExit`): Svelte has taken the tile out of the page by then, as
 * the Web Components tile's `disconnectedCallback` has, but its views are not torn down yet, so
 * the copy shows the tile as it was.
 */
export function useExitCopy(el: () => HTMLElement | undefined): void {
  let last: HTMLElement | undefined;
  $effect(() => {
    last = el();
  });
  onDestroy(() => {
    if (last) holdExit(last);
  });
}
