/** Attaches the shared card motion (cardMotion.ts) to the elements Svelte renders. */
import { onDestroy, untrack } from "svelte";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";

/**
 * Card move motion inside the element `el` gives, following the element when it mounts later or
 * changes; a change of `scope` is not a move (default: the element's `data-chlorofil-card`).
 */
export function useCardMotion(el: () => HTMLElement | undefined, scope?: () => string): void {
  $effect(() => {
    const now = el();
    if (!now) return;
    return untrack(() => cardMotion(now, scope ? { scope } : {}));
  });
}

/**
 * Holds the exit copy of the tile `el` gives as its component is destroyed: Svelte has taken the
 * tile out of the page by then, but its views are not torn down yet, so the copy shows the tile as
 * it was.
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
