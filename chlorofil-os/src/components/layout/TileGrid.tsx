import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import {
  type CardNode,
  DEFAULT_TILE_SPAN,
  type TileGrid as TileGridSpec,
  type TileSpan,
} from "@/core";
import type { CardActions } from "@/components/cardActions";
import { tileGrid, tileGridPacking } from "@/shell-common/classes";
import {
  gridFit,
  gridPacking,
  gridStyleOf,
  observeGridColumns,
  tileGridFor,
  tileSpansIn,
} from "@/shell-common/tiles";
import { cn } from "@/lib/cn";

/**
 * A ref for a grid and its column count (shell-common `observeGridColumns`), undefined until the
 * grid is mounted.
 */
function useGridColumns(): [(el: HTMLDivElement | null) => void, number | undefined] {
  const [columns, setColumns] = useState<number | undefined>(undefined);
  const stop = useRef<(() => void) | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    stop.current?.();
    stop.current = null;
    if (el) stop.current = observeGridColumns(el, setColumns);
  }, []);
  return [ref, columns];
}

interface TileGridProps {
  /** Where the tiles render: the layout, the container's options, whether in the dock. */
  readonly grid: TileGridSpec;
  readonly nodes: readonly CardNode[];
  readonly actions: CardActions;
  /** One tile at its resolved span, in `grid` (its resize handle's). */
  readonly render: (node: CardNode, span: TileSpan, grid: TileGridSpec) => ReactNode;
  /** The grid's classes; default the stage's `tileGrid`. */
  readonly className?: string;
}

/**
 * A grid of child tiles (decisions 211, 212, DS §2.4.2): the grid geometry and packing of the
 * container's options over the mount's, each tile at the span `tileSpansIn` resolves for it, fitted
 * to the columns the grid has (measured, so `clamp: "shrink"` and `fit: "row"` follow a resize).
 * `render` gets the same `grid` object while its layout, options and dock flag stay, so memoised
 * tiles keep.
 */
export function TileGrid({
  grid: given,
  nodes,
  actions,
  render,
  className = tileGrid,
}: TileGridProps) {
  const [ref, columns] = useGridColumns();
  const { layout, options, docked } = given;
  const grid = useMemo(() => tileGridFor(layout, options, docked), [layout, options, docked]);
  const { tiles } = actions.config;
  const spans = useMemo(
    () => tileSpansIn(nodes, tiles, grid, columns),
    [nodes, tiles, grid, columns],
  );
  return (
    <div
      ref={ref}
      data-tile-grid=""
      data-packing={gridPacking(tiles, grid.options)}
      data-fit={gridFit(tiles, grid.options)}
      className={cn(className, tileGridPacking[gridPacking(tiles, grid.options)])}
      style={gridStyleOf(grid.options)}
    >
      {nodes.map((node, i) => render(node, spans[i] ?? DEFAULT_TILE_SPAN, grid))}
    </div>
  );
}
