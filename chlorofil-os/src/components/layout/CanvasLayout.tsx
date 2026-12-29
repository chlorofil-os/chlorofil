import { useEffect, useRef } from "react";
import {
  type CardLayoutOptions,
  type CardNode,
  selectDisplayNumber,
  type WorkspaceState,
} from "@/core";
import { useCommandRegistry } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { ChildTile } from "@/components/card/CardThumbnail";
import { canvasFrame, canvasItem, canvasMoveHandle } from "@/shell-common/classes";
import {
  attachCanvas,
  canvasHandleAttrs,
  canvasItemAttrs,
  canvasItemStyle,
  canvasModel,
  canvasMovable,
} from "@/shell-common/canvas";

interface CanvasLayoutProps {
  readonly state: WorkspaceState;
  /** The container's live non-leaf children, in tree order. */
  readonly nodes: readonly CardNode[];
  readonly options: CardLayoutOptions | undefined;
  readonly actions: CardActions;
}

/**
 * The `canvas` layout (spec 05-shell §1.7): each child's tile in a frame at its cell, with a move
 * handle where it can be moved.
 */
export function CanvasLayout({ state, nodes, options, actions }: CanvasLayoutProps) {
  const ref = useRef<HTMLDivElement>(null);
  const registry = useCommandRegistry();
  const { strings } = actions.config;
  useEffect(() => {
    const el = ref.current;
    return el ? attachCanvas(el, { registry, strings }) : undefined;
  }, [registry, strings]);
  const model = canvasModel(state, nodes, actions.config, options);
  return (
    <div ref={ref} data-canvas="" data-tile-grid="" className={canvasFrame} style={model.style}>
      {model.tiles.map(({ node, placement }) => (
        <div
          key={node.id}
          {...canvasItemAttrs(placement)}
          className={canvasItem}
          style={canvasItemStyle(placement)}
        >
          <ChildTile
            node={node}
            number={selectDisplayNumber(state.tree, node.id)}
            actions={actions}
            cols={placement.span.cols}
            rows={placement.span.rows}
            grid={model.grid}
          />
          {canvasMovable(registry, node.id) ? (
            <button
              {...canvasHandleAttrs(strings, node.title, placement)}
              className={canvasMoveHandle}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}
