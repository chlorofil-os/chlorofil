import { useEffect, useRef } from "react";
import {
  type CardLayoutOptions,
  type CardNode,
  selectDisplayNumber,
  type WorkspaceState,
} from "@/core";
import { useCommandRegistry, useDockedKey } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { CardThumbnail, DockedTile } from "@/components/card/CardThumbnail";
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
 * The `canvas` layout (decisions 254–256, spec 05-shell §1.7): each child's thumbnail in a
 * `data-canvas-item` frame at its cell, with a move handle where it can be moved; the docked card's
 * is its placeholder, `DockedTile` (§1.4). Model and behaviour are shell-common's (`canvas.ts`).
 */
export function CanvasLayout({ state, nodes, options, actions }: CanvasLayoutProps) {
  const ref = useRef<HTMLDivElement>(null);
  const registry = useCommandRegistry();
  const { strings, tiles } = actions.config;
  useEffect(() => {
    const el = ref.current;
    return el ? attachCanvas(el, { registry, strings }) : undefined;
  }, [registry, strings]);
  const dockedIds = useDockedKey().split("\n");
  const model = canvasModel(nodes, tiles, options);
  return (
    <div ref={ref} data-canvas="" data-tile-grid="" className={canvasFrame} style={model.style}>
      {model.tiles.map(({ node, placement }) => {
        const Tile = dockedIds.includes(node.id) ? DockedTile : CardThumbnail;
        return (
          <div
            key={node.id}
            {...canvasItemAttrs(placement)}
            className={canvasItem}
            style={canvasItemStyle(placement)}
          >
            <Tile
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
        );
      })}
    </div>
  );
}
