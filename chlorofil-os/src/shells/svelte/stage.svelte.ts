/**
 * The stage's state (spec 05-shell §2.1). The first render of a zoom mounts only the child tiles
 * that paint, the rest once that frame has painted. Which card shows and where focus goes are the
 * controller's (stageController.ts).
 */
import { onDestroy } from "svelte";
import { type CardNode, selectDisplayNumber, selectNode } from "@/core";
import { controllerState } from "@/bindings/svelte";
import { zoomMotion } from "@/shell-common/classes";
import { firstPaintTiles, firstRenderTiles } from "@/shell-common/stageHeading";
import { stageMoves } from "@/shell-common/stageMoves";
import { watch, watchPre, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

interface StageState {
  /** The focused card, the root when it is gone. */
  readonly node: CardNode;
  /** Its hierarchical number. */
  readonly number: string;
  /** The body's zoom animation classes for the last focus change, "" for none. */
  readonly zoomClass: string;
  /** How many of the card's child tiles its grid mounts now: all but in a zoom's first render. */
  readonly tileLimit: number;
}

/** The stage of `shell`; `main` and `body` are the rendered frame and its body. */
export function useStage(
  shell: SvelteShell,
  main: () => HTMLElement | undefined,
  body: () => HTMLElement | undefined,
): StageState {
  const { stage } = shell;
  const snapshot = controllerState(stage);
  const tree = workspaceCurrent(shell.context.store, (state) => state.tree);
  const node = $derived(selectNode(tree.current, snapshot.current.focusId) ?? tree.current);
  const number = $derived(selectDisplayNumber(tree.current, node.id));
  const zoomClass = $derived.by(() => {
    const { zoom } = snapshot.current;
    return zoom ? zoomMotion[zoom] : "";
  });
  let tileLimit = $state(Number.POSITIVE_INFINITY);
  let lift = 0;
  const moves = stageMoves(main, body);
  watchPre(
    () => snapshot.current.focusId,
    () => {
      cancelAnimationFrame(lift);
      tileLimit = firstRenderTiles(
        tree.current,
        node,
        snapshot.current.left,
        firstPaintTiles(window.innerWidth, window.innerHeight),
      );
    },
  );
  onDestroy(() => cancelAnimationFrame(lift));
  watch(
    () => snapshot.current.focusId,
    () => {
      lift = requestAnimationFrame(() => {
        lift = requestAnimationFrame(() => {
          tileLimit = Number.POSITIVE_INFINITY;
        });
      });
      stage.settle(moves);
    },
  );
  return {
    get node() {
      return node;
    },
    get number() {
      return number;
    },
    get zoomClass() {
      return zoomClass;
    },
    get tileLimit() {
      return tileLimit;
    },
  };
}
