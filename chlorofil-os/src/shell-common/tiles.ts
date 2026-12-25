/**
 * Tile spans in the shells (decisions 211, 212, DS §2.4.2), framework-free and shared by both: the
 * CSS custom properties the mount, a grid and a tile carry, the grid's packing, the span each tile
 * draws at (core `resolveTileSpan` fitted to the grid's measured columns, then the row fit
 * `fitTileRows` across the grid when its `fit` is `row`, decision 217) and the column count
 * measurement. Geometry is CSS: `--chlorofil-tile-column`, `-row` and `-gap` (px; fallbacks 288,
 * 148, 24) set by page CSS on any ancestor, by the mount option `tiles` on the mount's container or
 * host, or by a container's grid options on its grid; a tile carries `--chlorofil-tile-cols` and
 * `-rows`, from which the shared classes (`tileFrame`, `tileGridItem`) size and place it. A
 * thumbnail's `ctx.tile` (decision 215) comes from here too: the span cell a shell feeds the mount
 * loop, the estimate before the first measurement, the view box measurement and the fit counts.
 * Each tile also resolves its shape (decision 257) and the grid its active breakpoint from its
 * measured width (decision 259, `observeGridMeasure`), which the tiles' spans are read at.
 */
import {
  BASE_BREAKPOINT,
  type CardId,
  type CardLayoutOptions,
  type CardNode,
  DEFAULT_TILE_SPAN,
  fitTileRows,
  getCardType,
  gridBreakpoint,
  type ResolvedTile,
  resolveTileShape,
  resolveTileSpan,
  sameResolvedTile,
  spansHonoured,
  tileBreakpointAt,
  type TileConfig,
  type TileFit,
  type TileGrid,
  type TilePacking,
  type TileBox,
  type TileSpan,
} from "@/core";

/** The custom properties of the grid geometry. */
export const TILE_COLUMN_PROPERTY = "--chlorofil-tile-column";
export const TILE_ROW_PROPERTY = "--chlorofil-tile-row";
export const TILE_GAP_PROPERTY = "--chlorofil-tile-gap";
/** The custom properties a tile carries: its column and row span. */
export const TILE_COLS_PROPERTY = "--chlorofil-tile-cols";
export const TILE_ROWS_PROPERTY = "--chlorofil-tile-rows";

/** The geometry properties for the px values given; an unset value sets nothing (CSS inherits). */
function geometryStyle(geometry: {
  readonly column?: number | undefined;
  readonly row?: number | undefined;
  readonly gap?: number | undefined;
}): Record<string, string> {
  const style: Record<string, string> = {};
  if (geometry.column !== undefined) style[TILE_COLUMN_PROPERTY] = `${geometry.column}px`;
  if (geometry.row !== undefined) style[TILE_ROW_PROPERTY] = `${geometry.row}px`;
  if (geometry.gap !== undefined) style[TILE_GAP_PROPERTY] = `${geometry.gap}px`;
  return style;
}

/** The inline style a mount carries for the `tiles` option's geometry (decision 212). */
export function tileMountStyleOf(config: TileConfig): Record<string, string> {
  return geometryStyle(config);
}

/**
 * Puts the `tiles` option's geometry on `el` (the React mount's container, the element's host);
 * returns the function that removes what it put.
 */
export function applyTileGeometry(el: HTMLElement, config: TileConfig): () => void {
  const style = tileMountStyleOf(config);
  for (const [name, value] of Object.entries(style)) el.style.setProperty(name, value);
  return () => {
    for (const name of Object.keys(style)) el.style.removeProperty(name);
  };
}

/** The inline style a grid carries for its container's `column`, `row` and `gap` options. */
export function gridStyleOf(options: CardLayoutOptions | undefined): Record<string, string> {
  return options ? geometryStyle(options) : {};
}

/** The inline style a tile carries for its span. */
export function tileSpanStyleOf(span: TileSpan): Record<string, string> {
  return { [TILE_COLS_PROPERTY]: String(span.cols), [TILE_ROWS_PROPERTY]: String(span.rows) };
}

/** A grid's packing: its container's `packing` option, else the mount's. */
export function gridPacking(
  config: TileConfig,
  options: CardLayoutOptions | undefined,
): TilePacking {
  return options?.packing ?? config.packing;
}

/** A grid's row fit (decision 217): its container's `fit` option, else the mount's. */
export function gridFit(config: TileConfig, options: CardLayoutOptions | undefined): TileFit {
  return options?.fit ?? config.fit;
}

/**
 * The grid a layout's tiles render in (`docked`: the dock's; `breakpoint`: its active one, decision
 * 259, none = `base`).
 */
export function tileGridFor(
  layout: string,
  options: CardLayoutOptions | undefined,
  docked = false,
  breakpoint?: string,
): TileGrid {
  return {
    layout,
    ...(options ? { options } : {}),
    ...(docked ? { docked } : {}),
    ...(breakpoint && breakpoint !== BASE_BREAKPOINT ? { breakpoint } : {}),
  };
}

/**
 * What `node`'s tile draws at in `grid` with `columns` tracks: its span (core `resolveTileSpan`),
 * shape (`resolveTileShape`, decision 257) and the breakpoint read (decision 260).
 */
export function tileSpanIn(
  node: CardNode,
  config: TileConfig,
  grid: TileGrid,
  columns: number | undefined,
): ResolvedTile {
  const def = getCardType(node.type);
  return {
    ...resolveTileSpan(node, def, config, grid, columns),
    shape: resolveTileShape(node, def, config, grid),
    breakpoint: gridBreakpoint(config, grid),
  };
}

/**
 * What `nodes`' tiles draw at, in order, in `grid` with `columns` tracks: each `tileSpanIn`, then
 * fitted across the row bands (core `fitTileRows`) when the grid's `fit` is `row` and it honours
 * spans (decision 217).
 */
export function tileSpansIn(
  nodes: readonly CardNode[],
  config: TileConfig,
  grid: TileGrid,
  columns: number | undefined,
): readonly ResolvedTile[] {
  const spans = nodes.map((node) => tileSpanIn(node, config, grid, columns));
  return gridFit(config, grid.options) === "row" && spansHonoured(config, grid)
    ? fitTileRows(spans, columns)
    : spans;
}

/**
 * How many columns `grid` has: its content width over its first track plus the column gap (the
 * explicit `auto-fill` tracks, whatever unit the page set them in; stretched tracks under
 * `fit: "row"` divide the width exactly, so a rounding hair under a whole count still counts); at
 * least 1.
 */
export function gridColumnsOf(grid: HTMLElement): number {
  const style = getComputedStyle(grid);
  const gap = parseFloat(style.columnGap) || 0;
  const track = parseFloat(style.gridTemplateColumns.split(" ")[0] ?? "");
  const width =
    grid.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
  if (!(track > 0) || !(width > 0)) return 1;
  return Math.max(1, Math.floor((width + gap) / (track + gap) + 0.01));
}

/** A tile grid's measure: its column count and its active breakpoint (decision 259). */
export interface GridMeasure {
  readonly columns: number;
  readonly breakpoint: string;
}

/** The attribute a tile grid carries its active breakpoint in (decision 259), with breakpoints. */
export const TILE_BREAKPOINT_ATTR = "data-tile-breakpoint";

/** `grid`'s content width in px: its client width less its inline padding. */
function gridWidthOf(grid: HTMLElement): number {
  const style = getComputedStyle(grid);
  return (
    grid.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0)
  );
}

/**
 * `grid`'s column count (`gridColumnsOf`) and active breakpoint: `tileBreakpointAt` its content
 * width (decision 259), `base` without `config.breakpoints`.
 */
export function gridMeasureOf(grid: HTMLElement, config: TileConfig): GridMeasure {
  return {
    columns: gridColumnsOf(grid),
    breakpoint:
      config.breakpoints.length > 0 ? tileBreakpointAt(config, gridWidthOf(grid)) : BASE_BREAKPOINT,
  };
}

/**
 * Calls `onChange` with `grid`'s column count and active breakpoint (`tileBreakpointAt` of its
 * content width, decision 259; `base` without `config.breakpoints`) now and whenever either
 * changes (one ResizeObserver), and keeps `data-tile-breakpoint` on `grid` while breakpoints are
 * configured; returns the function that stops.
 */
export function observeGridMeasure(
  grid: HTMLElement,
  config: TileConfig,
  onChange: (measure: GridMeasure) => void,
): () => void {
  const measure = () => gridMeasureOf(grid, config);
  const mark = (m: GridMeasure) => {
    if (config.breakpoints.length > 0) grid.setAttribute(TILE_BREAKPOINT_ATTR, m.breakpoint);
  };
  let last = measure();
  mark(last);
  onChange(last);
  const observer = new ResizeObserver(() => {
    const now = measure();
    if (now.columns === last.columns && now.breakpoint === last.breakpoint) return;
    last = now;
    mark(now);
    onChange(now);
  });
  observer.observe(grid);
  return () => observer.disconnect();
}

/**
 * The active breakpoint of the grid card `cardId`'s tile is drawn in (decision 260), looked up
 * under `root` across open shadow roots: the tile frame's grid's `data-tile-breakpoint`; undefined
 * when the tile or the attribute is missing. `RegistryOptions.tileBreakpoint` in every shell.
 */
export function tileBreakpointOf(root: ParentNode, cardId: CardId): string | undefined {
  const selector = `[data-chlorofil-card="${CSS.escape(cardId)}"][data-tile-span]`;
  const find = (node: ParentNode): Element | null => {
    const hit = node.querySelector(selector);
    if (hit) return hit;
    for (const el of node.querySelectorAll("*")) {
      const inner = el.shadowRoot && find(el.shadowRoot);
      if (inner) return inner;
    }
    return null;
  };
  let el: Element | null = find(root);
  while (el) {
    const grid: Element | null = el.closest("[data-tile-grid]");
    if (grid) return grid.getAttribute(TILE_BREAKPOINT_ATTR) ?? undefined;
    const host: Node = el.getRootNode();
    el = host instanceof ShadowRoot ? host.host : null;
  }
  return undefined;
}

/**
 * `RegistryOptions.tileBreakpoint` of every shell (decision 260): `tileBreakpointOf` the page's
 * document; undefined off the DOM.
 */
export function domTileBreakpoint(cardId: CardId): string | undefined {
  return typeof document === "undefined" ? undefined : tileBreakpointOf(document, cardId);
}

/**
 * Calls `onChange` with `grid`'s column count now and whenever it changes (a ResizeObserver);
 * returns the function that stops.
 */
export function observeGridColumns(
  grid: HTMLElement,
  onChange: (columns: number) => void,
): () => void {
  let last = gridColumnsOf(grid);
  onChange(last);
  const observer = new ResizeObserver(() => {
    const now = gridColumnsOf(grid);
    if (now === last) return;
    last = now;
    onChange(now);
  });
  observer.observe(grid);
  return () => observer.disconnect();
}

/** A value a shell feeds a mount and changes later (a tile's span, its latest `ctx.tile`). */
export interface ValueCell<T> {
  readonly get: () => T;
  /** Tells the listeners when the value is not the same as before (`same`, default `===`). */
  readonly set: (value: T) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

/** A value cell holding `initial`; `same` decides what counts as a change. */
export function valueCell<T>(
  initial: T,
  same: (a: T, b: T) => boolean = (a, b) => a === b,
): ValueCell<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (same(value, next)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * A tile's span cell: a change is a different `cols`, `rows`, shape or breakpoint (a
 * `ResolvedTile`'s, decisions 257, 260).
 */
export function tileSpanCell(initial: ResolvedTile): ValueCell<ResolvedTile> {
  return valueCell(initial, sameResolvedTile);
}

/**
 * The attributes a tile frame carries for its shape and breakpoint (decisions 258, 260):
 * `data-tile-shape` always, `data-tile-breakpoint` off `base`.
 */
export function tileShapeAttrsOf(tile: ResolvedTile): Record<string, string> {
  const breakpoint = tile.breakpoint ?? BASE_BREAKPOINT;
  return {
    "data-tile-shape": tile.shape ?? "rect",
    ...(breakpoint !== BASE_BREAKPOINT ? { "data-tile-breakpoint": breakpoint } : {}),
  };
}

/**
 * The tile frame around a thumbnail's view box on the default geometry (DS §2.4.2): the border,
 * the bar and the body's padding (`tileBody`: 12px vertical on a one-row tile, else 32px).
 */
const FRAME = { border: 2, bar: 41, padX: 32, padY: 32, padYCompact: 12 } as const;

/** The default geometry's px (decision 212): column, row unit, gap. */
const GEOMETRY = { column: 288, row: 148, gap: 24 } as const;

/**
 * The view box a tile of `span` has on the default geometry: `ctx.tile`'s width and height until
 * the shell has measured the box (a 1×2 tile: 254×245).
 */
export function estimateTileBox(span: TileSpan): { width: number; height: number } {
  const frameWidth = span.cols * GEOMETRY.column + (span.cols - 1) * GEOMETRY.gap;
  const frameHeight = span.rows * GEOMETRY.row + (span.rows - 1) * GEOMETRY.gap;
  const padY = span.rows === 1 ? FRAME.padYCompact : FRAME.padY;
  return {
    width: frameWidth - FRAME.border - FRAME.padX,
    height: frameHeight - FRAME.border - FRAME.bar - padY,
  };
}

/**
 * The view box height of a 1×2 tile (`estimateTileBox`): the height the fixed counts were made for.
 */
export const REGULAR_VIEW_HEIGHT = estimateTileBox(DEFAULT_TILE_SPAN).height;

/**
 * Calls `onChange` with `el`'s content box in whole px whenever it changes (a ResizeObserver); a
 * zero box (an off-screen tile whose content `content-visibility` skips) is not reported. Returns
 * the function that stops.
 */
export function observeViewBox(
  el: HTMLElement,
  onChange: (box: { width: number; height: number }) => void,
): () => void {
  let width = 0;
  let height = 0;
  const observer = new ResizeObserver((entries) => {
    const rect = entries.at(-1)?.contentRect;
    if (!rect) return;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w === 0 || h === 0 || (w === width && h === height)) return;
    width = w;
    height = h;
    onChange({ width: w, height: h });
  });
  observer.observe(el);
  return () => observer.disconnect();
}

/**
 * How many items of `size` px, `gap` px apart, fit in `room` px: at least `min` (default 1). For a
 * thumbnail's rows and lines from `ctx.tile.height` (decision 215).
 */
export function fitCount(room: number, size: number, gap = 0, min = 1): number {
  return Math.max(min, Math.floor((room + gap) / (size + gap)));
}

/**
 * How many slots of `pitch` px a view box of `height` px holds when a 1×2 tile holds `regular`:
 * `regular` plus one per `pitch` of height beyond the 1×2 box (rounded), at least 1. Each count
 * still fits, as the 1×2 count leaves more than half a pitch free.
 */
export function slotsForHeight(height: number, regular: number, pitch: number): number {
  return Math.max(1, regular + Math.round((height - REGULAR_VIEW_HEIGHT) / pitch));
}

/** The custom property a thumbnail's clamped text reads its line count from (`tileLineClamp`). */
export const TILE_LINES_PROPERTY = "--chlorofil-tile-lines";

/** The inline style of text clamped to `lines` lines (`tileLineClamp`). */
export function tileLinesStyleOf(lines: number): Record<string, string> {
  return { [TILE_LINES_PROPERTY]: String(lines) };
}

/**
 * The view height below which a thumbnail is short (a 1×1 tile's 93px): only its main content
 * shows.
 */
export const SHORT_VIEW_HEIGHT = 140;

/**
 * Whether a thumbnail has room beyond its main content (a summary line, an empty state's circle):
 * no `ctx.tile`, or one at least `SHORT_VIEW_HEIGHT` high.
 */
export function tileHasRoom(tile: TileBox | undefined): boolean {
  return !tile || tile.height >= SHORT_VIEW_HEIGHT;
}
