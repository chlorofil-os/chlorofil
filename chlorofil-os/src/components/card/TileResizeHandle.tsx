import { useEffect, useMemo, useRef } from "react";
import type { CardNode, TileGrid, TileSpan } from "@/core";
import { useCommandRegistry, useWorkspaceStore } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { useLatest } from "@/components/hooks";
import { tileResizeHandle } from "@/shell-common/classes";
import { attachTileResize, TILE_RESIZE_ATTR } from "@/shell-common/tileResize";
import { createTileResizeController } from "@/shell-common/tileResizeController";

interface TileResizeHandleProps {
  readonly node: CardNode;
  /** The span the tile draws at. */
  readonly span: TileSpan;
  /** The grid the tile is in; none (a board column, a bin) = no handle. */
  readonly grid: TileGrid | undefined;
  readonly actions: CardActions;
}

/**
 * A tile's resize handle (spec 05-shell §1.6, DS §2.4.2): the corner grip shell-common
 * `attachTileResize` drives, drawn where the tile resize controller gives it attributes, with the
 * controller's session (each resize one `workspace.card.setTile`). Focusable with Shift+arrow
 * steps only with `tiles.resize.keys`.
 */
export function TileResizeHandle({ node, span, grid, actions }: TileResizeHandleProps) {
  const { config } = actions;
  const store = useWorkspaceStore();
  const registry = useCommandRegistry();
  const controller = useMemo(
    () => createTileResizeController({ store, registry, config }),
    [store, registry, config],
  );
  const ref = useRef<HTMLSpanElement>(null);
  const handle = controller.handle(node.id, span, grid);
  const shown = handle !== null;
  const latest = useLatest({ span, grid });
  useEffect(() => {
    const el = ref.current;
    if (!shown || !el) return;
    return attachTileResize(
      el,
      controller.session({
        id: node.id,
        frame: () => el.parentElement,
        span: () => latest.current.span,
        grid: () => latest.current.grid,
      }),
    );
  }, [shown, controller, node.id, latest]);
  if (!handle) return null;
  const { tabindex, ...attrs } = handle;
  return (
    <span
      ref={ref}
      {...{ [TILE_RESIZE_ATTR]: "" }}
      data-no-drag=""
      tabIndex={Number(tabindex)}
      {...attrs}
      className={tileResizeHandle}
    />
  );
}
