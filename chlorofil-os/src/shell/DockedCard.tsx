import { useId, useRef } from "react";
import { PanelBottomClose, PanelRightClose } from "lucide-react";
import {
  type CardNode,
  childNumber,
  DOCK_ATTR,
  DOCK_HEIGHT,
  DOCK_POSITION_ATTR,
  DOCK_TYPE,
  DOCK_WIDTH,
  liveChildren,
  liveIndexOf,
  selectDisplayNumber,
  selectDockNode,
  selectNode,
} from "@/core";
import { CardThumbnail, DockedTile } from "@/components/card/CardThumbnail";
import { CardLayout } from "@/components/layout/CardLayout";
import { TrashDropOverlay } from "@/components/card/TrashDropOverlay";
import { DANGER_RING, NEST_RING } from "@/components/card/useTileDrag";
import type { CardActions } from "@/components/cardActions";
import { CardViewHost } from "@/components/host/CardViewHost";
import { IconButton } from "@/components/ui";
import { useCardMotion } from "@/components/hooks";
import {
  dockBody,
  dockTabsBody,
  dockFrame,
  dockGrid,
  dockPlacement,
  dockResizeHandle,
  dockResizeHandleTop,
} from "@/shell-common/classes";
import { tileGridFor } from "@/shell-common/tiles";
import { TileGrid } from "@/components/layout/TileGrid";
import {
  useControllerSelect,
  useControllerSnapshot,
  useDockedKey,
  useWorkspaceTree,
} from "@/bindings/react";
import { dropMark } from "@/shell-common/dragController";
import {
  type DockController,
  dockFrameHeight,
  dockFrameWidth,
} from "@/shell-common/dockController";
import { cn } from "@/lib/cn";
import { BarSeparator } from "./BarSeparator";
import { CardTitleBar } from "./CardTitleBar";
import { ResizeHandle } from "./ResizeHandle";

/**
 * The dock (spec 05-shell §1.4): the card in `ui.dockedCardId` in the standard full-size frame;
 * with two or more cards docked in the slot, its dock card in the `tabs` layout instead (decisions
 * 246, 247, 262), `data-docked-card` still naming the card shown (title bar with toolbar and card
 * menu, then its full view; a container's children as one column of thumbnails), as wide as the
 * device's `ui.dockWidth` (360px at first, at most half the row beside the stage), resized by the
 * handle on its left edge. Its title bar is one row: no stage navigation (Zoom out), and Undock
 * always last. `overlay`: drawn over the stage card's body (the layout passes it there below
 * 1024px), so the stage title bar and the `classic` top bar stay uncovered. Escape inside it does
 * not move the stage (core/browser/keys.ts). Its body is a drop target (spec 03-views §4, plan
 * decision 94): a drop there appends to the docked card (the frame shows the accent ring), or on a
 * docked trash moves the card to the trash (the destructive ring and tint); a container's child
 * tiles are sources and targets as on the stage. Nothing renders while nothing is docked. Which
 * card, how wide, the resize save and Undock are `controller`'s (shell-common/dockController.ts).
 * The bottom slot's controller (decision 239, a shell with `dock.bottom`) gives a row under the
 * navigation panel and the stage instead: full width, as high as the device's `ui.dockHeight`
 * (280px at first, at most half the page), resized by the handle on its top edge, never an overlay.
 * The frame carries `data-dock-position`, so the card's full view can lay itself out for the column
 * or the row.
 */
export function DockedCard({
  controller,
  actions,
  overlay,
}: {
  controller: DockController;
  actions: CardActions;
  overlay: boolean;
}) {
  const { cardId: dockedId, width, position, height } = useControllerSnapshot(controller);
  const below = position === "bottom";
  const tree = useWorkspaceTree();
  const dockedIds = useDockedKey().split("\n");
  const headingId = useId();
  const mark = useControllerSelect(actions.drag, (now) =>
    dockedId === undefined ? null : dropMark(now, dockedId),
  );
  const nesting = mark === "nest";
  const trashing = mark === "trash";
  const frameRef = useRef<HTMLElement>(null);
  useCardMotion(frameRef, dockedId ?? "");
  const docked = dockedId === undefined ? undefined : selectNode(tree, dockedId);
  if (!docked) return null;
  const dockNode = selectDockNode(tree, position);
  const node = dockNode && liveChildren(dockNode).length > 1 ? dockNode : docked;
  const number = selectDisplayNumber(tree, node.id);
  const { strings } = actions.config;
  return (
    <aside
      ref={frameRef}
      aria-labelledby={headingId}
      {...{ [DOCK_ATTR]: docked.id, [DOCK_POSITION_ATTR]: position }}
      className={cn(
        dockFrame,
        below ? dockPlacement.below : overlay ? dockPlacement.overlay : dockPlacement.beside,
        nesting && NEST_RING,
        trashing && DANGER_RING,
      )}
      style={
        below ? { height: dockFrameHeight(height) } : { width: dockFrameWidth(width, overlay) }
      }
    >
      {below ? (
        <ResizeHandle
          width={height}
          range={DOCK_HEIGHT}
          edge="top"
          label={strings.resizeDock}
          className={dockResizeHandleTop}
          dataAttr="data-dock-resize"
          onDraft={controller.draftHeight}
          onCommit={controller.commitHeight}
        />
      ) : (
        <ResizeHandle
          width={width}
          range={DOCK_WIDTH}
          edge="left"
          label={strings.resizeDock}
          className={dockResizeHandle}
          dataAttr="data-dock-resize"
          onDraft={controller.draftWidth}
          onCommit={controller.commitWidth}
        />
      )}
      <CardTitleBar
        node={node}
        number={number}
        headingId={headingId}
        actions={actions}
        level={2}
        trailing={
          <>
            <BarSeparator />
            <IconButton
              icon={below ? PanelBottomClose : PanelRightClose}
              label={strings.undock}
              className="shrink-0"
              onClick={controller.undock}
            />
          </>
        }
      />
      <div className="relative flex min-h-0 flex-1 flex-col">
        {trashing ? <TrashDropOverlay label={strings.dropToTrash} /> : null}
        <div
          {...actions.drag.intoProps(node.id, "dock")}
          className={node.type === DOCK_TYPE ? dockTabsBody : dockBody}
        >
          <CardViewHost
            key={node.id}
            node={node}
            size="full"
            strings={strings}
            renderLayout={(spec) => (
              <CardLayout
                ownerId={node.id}
                spec={spec}
                actions={actions}
                {...(spec.source === "children"
                  ? {
                      renderTiles: (tiles: readonly CardNode[]) => (
                        <TileGrid
                          grid={tileGridFor(spec.layout, spec.options, true)}
                          nodes={tiles}
                          actions={actions}
                          className={dockGrid}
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
    </aside>
  );
}
