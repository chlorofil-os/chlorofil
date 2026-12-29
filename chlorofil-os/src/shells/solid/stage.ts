/**
 * The stage's state (spec 05-shell §2.1). The first render of a zoom mounts only the child tiles
 * that paint, the rest once that frame has painted. Which card shows and where focus goes are the
 * controller's (stageController.ts).
 */
import { createMemo, createSignal, onCleanup } from "solid-js";
import { type CardNode, selectDisplayNumber, selectNode } from "@/core";
import { useControllerSnapshot, useWorkspace } from "@/bindings/solid";
import { zoomMotion } from "@/shell-common/classes";
import { firstPaintTiles, firstRenderTiles } from "@/shell-common/stageHeading";
import { stageMoves } from "@/shell-common/stageMoves";
import { watch, watchPre } from "./reactive";
import type { SolidShell } from "./shell";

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
  shell: SolidShell,
  main: () => HTMLElement | undefined,
  body: () => HTMLElement | undefined,
): StageState {
  const { stage } = shell;
  const snapshot = useControllerSnapshot(stage);
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const node = createMemo(() => selectNode(tree(), snapshot().focusId) ?? tree());
  const number = createMemo(() => selectDisplayNumber(tree(), node().id));
  const zoomClass = createMemo(() => {
    const { zoom } = snapshot();
    return zoom ? zoomMotion[zoom] : "";
  });
  const [tileLimit, setTileLimit] = createSignal(Number.POSITIVE_INFINITY);
  let lift = 0;
  const moves = stageMoves(main, body);
  watchPre(
    () => snapshot().focusId,
    () => {
      cancelAnimationFrame(lift);
      setTileLimit(
        firstRenderTiles(
          tree(),
          node(),
          snapshot().left,
          firstPaintTiles(window.innerWidth, window.innerHeight),
        ),
      );
    },
  );
  onCleanup(() => {
    cancelAnimationFrame(lift);
  });
  watch(
    () => snapshot().focusId,
    () => {
      lift = requestAnimationFrame(() => {
        lift = requestAnimationFrame(() => {
          setTileLimit(Number.POSITIVE_INFINITY);
        });
      });
      stage.settle(moves);
    },
  );
  return {
    get node() {
      return node();
    },
    get number() {
      return number();
    },
    get zoomClass() {
      return zoomClass();
    },
    get tileLimit() {
      return tileLimit();
    },
  };
}
