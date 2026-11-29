/**
 * Card move motion in the Solid shell (decisions 190, 197, spec 05-shell §6.3), as the React
 * shell's `useCardMotion` and `useExitCopy`: shell-common/cardMotion.ts on the stage frame, the
 * dock frame and the panel trees (their tiles, icon cells, preview rows and layout items glide,
 * appear and leave), and the exit copy a leaving tile holds. Framework-free motion; these only
 * attach it to the elements Solid renders.
 */
import { createEffect, onCleanup, untrack } from "solid-js";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";

/**
 * Card move motion inside the element `el` gives while it is rendered, following the element when
 * it mounts later or changes; `scope` is what a change of is not a move (default: the element's
 * `data-chlorofil-card`).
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
 * Holds the exit copy of the tile `el` gives as its component is disposed (decision 197,
 * shell-common/cardMotion.ts `holdExit`): Solid disposes a tile's owner before it removes the
 * tile's nodes, so the copy is taken while the tile and its views are still on the page.
 */
export function useExitCopy(el: () => HTMLElement | undefined): void {
  onCleanup(() => {
    const now = el();
    if (now?.isConnected) holdExit(now);
  });
}
