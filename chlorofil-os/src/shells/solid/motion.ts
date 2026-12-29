/** Attaches the shared card motion (cardMotion.ts) to the elements Solid renders. */
import { createEffect, onCleanup, untrack } from "solid-js";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";

/**
 * Card move motion inside the element `el` gives, following the element when it mounts later or
 * changes; a change of `scope` is not a move (default: the element's `data-chlorofil-card`).
 */
export function useCardMotion(el: () => HTMLElement | undefined, scope?: () => string): void {
  createEffect(() => {
    const now = el();
    if (!now) return;
    const stop = untrack(() => cardMotion(now, scope ? { scope } : {}));
    onCleanup(stop);
  });
}

/**
 * Holds the exit copy of the tile `el` gives as its component is disposed: Solid disposes a tile's
 * owner before it removes the tile's nodes, so the copy is taken while the tile and its views are
 * still on the page.
 */
export function useExitCopy(el: () => HTMLElement | undefined): void {
  onCleanup(() => {
    const now = el();
    if (now?.isConnected) holdExit(now);
  });
}
