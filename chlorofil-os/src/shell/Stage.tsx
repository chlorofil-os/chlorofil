import { type ReactNode, useDeferredValue, useEffect, useRef } from "react";
import { selectDisplayNumber, selectNode } from "@/core";
import { ChildLayout } from "@/components/layout/ChildLayout";
import { TrashDropOverlay } from "@/components/card/TrashDropOverlay";
import { useCardMotion } from "@/components/hooks";
import { dropMark } from "@/shell-common/dragController";
import { stageBody, stageFrame, trashRing, zoomMotion } from "@/shell-common/classes";
import {
  useCardTypesRevision,
  useControllerSelect,
  useControllerSnapshot,
  useWorkspaceTree,
} from "@/bindings/react";
import { cn } from "@/lib/cn";
import { CardTitleBar } from "./CardTitleBar";
import { CardViewHost } from "@/components/host/CardViewHost";
import {
  firstPaintTiles,
  firstRenderTiles,
  focusStageHeading,
  focusWhenShown,
  STAGE_HEADING_ID,
  tileSelector,
} from "@/shell-common/stageHeading";
import { useShellModel } from "@/state/shellModel";

interface StageProps {
  /**
   * Title bar slots (layout `cards`): `[≡]` + breadcrumb before, `[⋯]` after (spec 05-shell §1.2).
   */
  titleLeading?: ReactNode;
  titleTrailing?: ReactNode;
  /** Directly under the title bar, inside the frame (layout `cards`: the save-failure banner). */
  banner?: ReactNode;
  /**
   * Drawn over the body, below the title bar and banner: the dock below 1024px (spec 05-shell
   * §1.4).
   */
  overlay?: ReactNode;
}

/**
 * The single stage (spec 05-shell §1.1): the focused card in the one full-size frame, a drop target
 * that appends to it. The tile of the card just left is always in the first render, as it takes
 * focus; the rest of a long child list mounts deferred. The body is a fresh element per focused
 * card, so its zoom animation runs once per zoom. Which card shows, the zoom and where focus goes
 * are the stage controller's: this renders its snapshot and calls `settle` once it has.
 */
export function Stage({ titleLeading, titleTrailing, banner, overlay }: StageProps) {
  const { actions, stage: controller } = useShellModel();
  const tree = useWorkspaceTree();
  const { focusId, left, zoom } = useControllerSnapshot(controller);
  useCardTypesRevision();
  const node = selectNode(tree, focusId) ?? tree;
  const number = selectDisplayNumber(tree, node.id);
  const mainRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useCardMotion(mainRef);
  const trashing = useControllerSelect(actions.drag, (now) => dropMark(now, node.id) === "trash");

  const settledFocus = useDeferredValue(focusId);
  const tileCount =
    settledFocus !== focusId
      ? firstRenderTiles(tree, node, left, firstPaintTiles(window.innerWidth, window.innerHeight))
      : Number.POSITIVE_INFINITY;

  useEffect(() => {
    controller.settle({
      toTop: () => bodyRef.current?.scrollTo({ top: 0 }),
      toHeading: () => focusStageHeading(),
      toTile: (target, current) => {
        const main = mainRef.current;
        if (!main) {
          focusStageHeading();
          return;
        }
        const find = (id: string) => main.querySelector<HTMLElement>(tileSelector(id, "any"));
        focusWhenShown(main, () => find(target.left) ?? find(target.thumbnail), {
          current,
          fallback: () => focusStageHeading(),
        });
      },
    });
  }, [controller, focusId]);

  return (
    <main
      ref={mainRef}
      aria-labelledby={STAGE_HEADING_ID}
      data-chlorofil-card={node.id}
      data-zoom-pending={settledFocus !== focusId ? "" : undefined}
      className={stageFrame}
    >
      <CardTitleBar
        node={node}
        number={number}
        headingId={STAGE_HEADING_ID}
        actions={actions}
        leading={titleLeading}
        trailing={titleTrailing}
      />
      {banner}
      <div className={cn("relative flex min-h-0 flex-1 flex-col", trashing && trashRing)}>
        {trashing ? <TrashDropOverlay label={actions.config.strings.dropToTrash} /> : null}
        {overlay}
        <div
          key={node.id}
          ref={bodyRef}
          data-stage-body=""
          {...actions.drag.intoProps(node.id, "stage")}
          className={cn(stageBody, zoom && zoomMotion[zoom])}
        >
          <CardViewHost
            key={node.id}
            node={node}
            size="full"
            recommended
            strings={actions.config.strings}
            renderLayout={(spec) => (
              <ChildLayout
                node={node}
                number={number}
                spec={spec}
                actions={actions}
                limit={tileCount}
              />
            )}
          />
        </div>
      </div>
    </main>
  );
}
