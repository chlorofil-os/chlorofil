import { type ReactNode, useDeferredValue, useEffect, useRef } from "react";
import { type CardNode, childNumber, liveIndexOf, selectDisplayNumber, selectNode } from "@/core";
import { CardLayout } from "@/components/layout/CardLayout";
import { TileGrid } from "@/components/layout/TileGrid";
import { CardThumbnail, DockedTile } from "@/components/card/CardThumbnail";
import { TrashDropOverlay } from "@/components/card/TrashDropOverlay";
import { TRASH_RING } from "@/components/card/useTileDrag";
import type { CardActions } from "@/components/cardActions";
import { useCardMotion } from "@/components/hooks";
import { dropMark } from "@/shell-common/dragController";
import { stageBody, stageFrame, zoomMotion } from "@/shell-common/classes";
import { tileGridFor } from "@/shell-common/tiles";
import {
  useCardTypesRevision,
  useControllerSelect,
  useControllerSnapshot,
  useDockedKey,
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
import type { StageController } from "@/shell-common/stageController";

interface StageProps {
  /** The stage's controller (shell-common/stageController.ts): the card shown, the zoom, focus. */
  controller: StageController;
  actions: CardActions;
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
  /** Appended last to the stage frame's classes (spec 05-shell §9; precedence: `cn`). */
  className?: string | undefined;
  /** Appended last to every thumbnail frame's classes (spec 05-shell §9). */
  tileClassName?: string | undefined;
}

/**
 * The single stage (spec 05-shell §1.1): the focused card, root included, in the one full-size card
 * frame (spec 02-card-types §1, 05-shell §1.2) — its children as thumbnails, grandchildren as icons
 * inside them (max 6), nothing deeper (spec 02-card-types §1, 05-shell §10). Not a dialog: `<main>`
 * (spec 05-shell §6.1). The body is the focused card's full view (spec 03-views §1); a container's
 * view asks for the grid of child thumbnails, which the stage renders into it. After a zoom the
 * body scrolls to top and keyboard focus goes to the tile of the card just left, else to the H1
 * (spec 05-shell §2.1); that tile is always in the first render, the rest of a long child list
 * mounts deferred. Above the view, the shell's strip of the type's recommended actions (DS §3.9).
 * The body is a drop target: a card dropped on it outside any tile goes last into the focused card
 * (spec 03-views §4). The docked card's tile is a placeholder (`DockedTile`, spec 05-shell §1.4).
 * The grid arrives in a follow-up pass of the same task (the view mounts first), so a tile not
 * there yet is looked up again in the next frame. The body is a fresh element per focused card, so
 * its zoom animation (spec 02-card-types §1 "Motion") runs once per zoom, unless the zoom ran as a
 * view transition (shell-common/zoomTransition.ts), which replaces it. Which card shows, the card
 * left, the zoom and where focus goes are the stage controller's (shell-common/stageController.ts):
 * this renders its snapshot and calls `settle` once it has.
 */
export function Stage({
  controller,
  actions,
  titleLeading,
  titleTrailing,
  banner,
  overlay,
  className,
  tileClassName,
}: StageProps) {
  const tree = useWorkspaceTree();
  const { focusId, left, zoom } = useControllerSnapshot(controller);
  const dockedIds = useDockedKey().split("\n");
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
      className={cn(stageFrame, className)}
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
      <div className={cn("relative flex min-h-0 flex-1 flex-col", trashing && TRASH_RING)}>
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
              <CardLayout
                ownerId={node.id}
                spec={spec}
                actions={actions}
                {...(spec.source === "children"
                  ? {
                      renderTiles: (tiles: readonly CardNode[]) => (
                        <TileGrid
                          grid={tileGridFor(spec.layout, spec.options)}
                          nodes={tiles.slice(0, tileCount)}
                          actions={actions}
                          render={(child, span, grid) => {
                            const Tile = dockedIds.includes(child.id) ? DockedTile : CardThumbnail;
                            return (
                              <Tile
                                key={child.id}
                                node={child}
                                number={childNumber(number, liveIndexOf(node, child))}
                                actions={actions}
                                cols={span.cols}
                                rows={span.rows}
                                shape={span.shape}
                                breakpoint={span.breakpoint}
                                grid={grid}
                                className={tileClassName}
                              />
                            );
                          }}
                        />
                      ),
                    }
                  : {})}
              />
            )}
          />
        </div>
      </div>
    </main>
  );
}
