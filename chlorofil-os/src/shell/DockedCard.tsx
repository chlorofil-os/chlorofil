import { useId, useRef } from "react";
import { PanelBottomClose, PanelRightClose } from "lucide-react";
import {
  DOCK_ATTR,
  DOCK_HEIGHT,
  DOCK_POSITION_ATTR,
  DOCK_TYPE,
  DOCK_WIDTH,
  liveChildren,
  selectDisplayNumber,
  selectDockNode,
  selectNode,
} from "@/core";
import { ChildLayout } from "@/components/layout/ChildLayout";
import { TrashDropOverlay } from "@/components/card/TrashDropOverlay";
import { CardViewHost } from "@/components/host/CardViewHost";
import { IconButton } from "@/components/ui";
import { useCardMotion } from "@/components/hooks";
import {
  dangerRing,
  dockBody,
  dockTabsBody,
  dockFrame,
  dockPlacement,
  dockResizeHandle,
  dockResizeHandleTop,
  nestRing,
} from "@/shell-common/classes";
import { useControllerSelect, useControllerSnapshot, useWorkspaceTree } from "@/bindings/react";
import { dropMark } from "@/shell-common/dragController";
import {
  type DockController,
  dockFrameHeight,
  dockFrameWidth,
} from "@/shell-common/dockController";
import { cn } from "@/lib/cn";
import { useShellModel } from "@/state/shellModel";
import { BarSeparator } from "./BarSeparator";
import { CardTitleBar } from "./CardTitleBar";
import { ResizeHandle } from "./ResizeHandle";

/**
 * The dock (spec 05-shell §1.4): the docked card beside the stage, or as a row under it for the
 * bottom slot; the slot's dock card in the `tabs` layout while it holds more than one. `overlay`:
 * drawn over the stage card's body.
 */
export function DockedCard({
  controller,
  overlay = false,
}: {
  controller: DockController;
  overlay?: boolean;
}) {
  const { actions } = useShellModel();
  const { cardId: dockedId, width, position, height } = useControllerSnapshot(controller);
  const below = position === "bottom";
  const tree = useWorkspaceTree();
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
        nesting && nestRing,
        trashing && dangerRing,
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
              <ChildLayout node={node} number={number} spec={spec} actions={actions} docked />
            )}
          />
        </div>
      </div>
    </aside>
  );
}
