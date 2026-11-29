/**
 * The Solid shell's stage (spec 05-shell §1.1, §2.1), for `Stage.tsx`: the stage controller's
 * snapshot (the card shown, the zoom) through the Solid binding (decision 234), the card's node
 * and number, and the controller's `settle` once Solid has rendered a focus change: the new body
 * scrolls to its top and keyboard focus goes to the tile of the card just left, else to the stage
 * heading. The first render of a zoom mounts only the child tiles that paint (spec 05-shell §10,
 * `firstRenderTiles`), the rest once that frame has painted. Which card shows and where focus goes
 * are the controller's.
 */
import { createMemo, createSignal, onCleanup } from "solid-js";
import { type CardNode, selectDisplayNumber, selectNode } from "@/core";
import { useControllerSnapshot, useWorkspace } from "@/bindings/solid";
import { zoomMotion } from "@/shell-common/classes";
import {
  firstPaintTiles,
  firstRenderTiles,
  focusStageHeading,
  focusWhenShown,
  tileSelector,
} from "@/shell-common/stageHeading";
import { watch, watchPre } from "./reactive";
import type { SolidShell } from "./shell";

/** What the stage renders. */
export interface StageState {
  /** The focused card, the root when it is gone. */
  readonly node: CardNode;
  /** Its hierarchical number. */
  readonly number: string;
  /** The body's zoom animation classes for the last focus change, "" for none. */
  readonly zoomClass: string;
  /** How many of the card's child tiles its grid mounts now: all but in a zoom's first render. */
  readonly tileLimit: number;
}

/** The stage of `shell`; `main` and `body` give the rendered frame and its body. */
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
      stage.settle({
        toTop: () => body()?.scrollTo({ top: 0 }),
        toHeading: () => {
          focusStageHeading();
        },
        toTile: (target, current) => {
          const frame = main();
          if (!frame) {
            focusStageHeading();
            return;
          }
          const find = (id: string) => frame.querySelector<HTMLElement>(tileSelector(id, "any"));
          focusWhenShown(frame, () => find(target.left) ?? find(target.thumbnail), {
            current,
            fallback: () => {
              focusStageHeading();
            },
          });
        },
      });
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
