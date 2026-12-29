/**
 * Where a tile shows its resize handle, and the one `setTile` a resize makes (spec 05-shell §1.6).
 * The running session lives on the handle (tileResize.ts), so the snapshot is always null. It reads
 * only the context it is given, so a `<chlorofil-card>` outside a workspace can make one.
 */
import { gridBreakpoint, selectNode, type CardId, type TileGrid, type TileSpan } from "@/core";
import { callUi, type Controller, createController, type ShellContext } from "./controller";
import { fill } from "./strings";
import {
  TILE_RESIZE_TOOL,
  tileHandleAttrs,
  tileHandleShown,
  tileResizeLimits,
  type TileResizeOptions,
} from "./tileResize";

type TileResizeContext = Pick<ShellContext, "store" | "registry" | "config">;

/** One tile's handle as the shell draws it now. */
export interface TileResizeTile {
  readonly id: CardId;
  /** The tile's frame, the box the handle resizes. */
  readonly frame: () => HTMLElement | null;
  /** The span the tile draws at. */
  readonly span: () => TileSpan;
  /** The grid the tile is in; none (a board column, a bin) = no handle. */
  readonly grid: () => TileGrid | undefined;
}

export interface TileResizeController extends Controller<null> {
  /**
   * The attributes of the handle of `id`'s tile at `span` in `grid`, or null where it has none
   * (`tileHandleShown`).
   */
  readonly handle: (
    id: CardId,
    span: TileSpan,
    grid: TileGrid | undefined,
  ) => Record<string, string> | null;
  /**
   * What `attachTileResize` needs for `tile`; its limits are its own span alone while it has no
   * grid or card.
   */
  readonly session: (tile: TileResizeTile) => TileResizeOptions;
}

export function createTileResizeController(shell: TileResizeContext): TileResizeController {
  const { store, registry, config } = shell;
  const nodeOf = (id: CardId) => selectNode(store.getState().tree, id);
  const accepts = (args: { cardId: string }) =>
    registry.checkCall(TILE_RESIZE_TOOL, args, "ui") === true;
  return {
    ...createController<null>(null).controller,
    handle: (id, span, grid) => {
      const node = nodeOf(id);
      if (!node || !grid || !tileHandleShown(config.tiles, node, grid, accepts)) return null;
      const limits = tileResizeLimits(config.tiles, node, grid);
      return tileHandleAttrs(config.strings, node.title, span, limits, config.tiles.resize.keys);
    },
    session: (tile) => ({
      frame: tile.frame,
      span: tile.span,
      limits: () => {
        const node = nodeOf(tile.id);
        const grid = tile.grid();
        const span = tile.span();
        return node && grid ? tileResizeLimits(config.tiles, node, grid) : { min: span, max: span };
      },
      keys: () => config.tiles.resize.keys,
      commit: ({ cols, rows }) => {
        const grid = tile.grid();
        const at =
          grid && config.tiles.breakpoints.length > 0
            ? { breakpoint: gridBreakpoint(config.tiles, grid) }
            : {};
        void callUi(shell, TILE_RESIZE_TOOL, { cardId: tile.id, cols, rows, ...at });
      },
      valueText: ({ cols, rows }) => fill(config.strings.tileSpanText, { cols, rows }),
    }),
  };
}
