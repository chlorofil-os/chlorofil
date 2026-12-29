/**
 * Tile spans (decisions 211–217, 257–260): a tile in a grid spans `cols` columns × `rows` row
 * units. Pure, no DOM. Configuration resolves in layers, each over the one before: the framework
 * defaults, the mount option `tiles`, the card type, the container's grid layout options and the
 * card's own override (`CardNode.tile`, or its entry in the parent's `childSpans`). Shapes resolve
 * in the same layers. With `tiles.breakpoints` every span layer may hold one span per breakpoint,
 * read at the grid's active one.
 */
import { isPlainObject } from "./jsonSchema";
import type { CardNode } from "./model";
import type { ThumbnailSize } from "./registry";
import type { CardLayoutOptions } from "./view";

/** A tile's size in grid tracks: columns × row units. */
export interface TileSpan {
  readonly cols: number;
  readonly rows: number;
}

/** A closed set; free paths are a view's job. */
export type TileShape = "rect" | "circle" | "pill" | "hexagon";

/** In the Size submenu's order. */
export const TILE_SHAPES: readonly TileShape[] = ["rect", "circle", "pill", "hexagon"];

/** The breakpoint of a grid without `tiles.breakpoints`, or narrower than the smallest. */
export const BASE_BREAKPOINT = "base";

/** `cols` × `rows` is the layer's base; `bp` its span per breakpoint name. */
export interface TileSpanLayer extends TileSpan {
  readonly bp?: Readonly<Record<string, TileSpan>>;
}

/** A card's own override (`CardNode.tile`): a span layer and a shape. */
export interface TileOverride extends TileSpanLayer {
  readonly shape?: TileShape;
}

/**
 * What a tile draws at; absent = `rect`, `base`. `breakpoint` is the one the span was resolved at.
 */
export interface ResolvedTile extends TileSpan {
  readonly shape?: TileShape;
  readonly breakpoint?: string;
}

/** `min` is the least grid width in px, `maxCols` the column cap. */
export interface TileBreakpoint {
  readonly name: string;
  readonly min: number;
  readonly maxCols?: number;
}

/** `tiles.breakpoints: true`: name → least grid content width in px. */
export const DEFAULT_TILE_BREAKPOINTS: Readonly<Record<string, number>> = {
  sm: 600,
  md: 900,
  lg: 1200,
};

/** What a card type can be sized to. */
export interface TileSpanLimits {
  readonly min?: TileSpan;
  readonly max?: TileSpan;
  /** When given, only these spans (within `min` and `max`). */
  readonly allowed?: readonly TileSpan[];
}

export interface TilePreset extends TileSpan {
  readonly label: string;
}

/**
 * `grid-auto-flow: row` (tree order, gaps kept) or `row dense` (gaps filled; visual order may
 * differ).
 */
export type TilePacking = "ordered" | "dense";

/**
 * How a grid draws its tiles' spans across a row: `row` (the default) in row bands, each tile
 * narrowed to the band's free columns and drawn at the band's height; `none` as resolved (a tile
 * too wide for the row's free columns wraps, leaving a hole).
 */
export type TileFit = "none" | "row";

/** On a grid narrower than a span: shrink it to the columns that fit, or keep it and scroll. */
export type TileClamp = "shrink" | "keep";

/** Where an override is stored: on the card, or in its parent's `childSpans`. */
export type TileStorage = "card" | "parent";

/** Which resize affordances exist. */
export interface TileResize {
  readonly handle?: boolean;
  readonly menu?: boolean;
  readonly keys?: boolean;
}

/** Where spans apply: the layouts that honour them, and whether a docked container's grid does. */
export interface TileScope {
  readonly layouts?: readonly string[];
  readonly docked?: boolean;
}

/**
 * The mount option `tiles`. Geometry in px (`column`, `row`, `gap`), when given, goes on the mount
 * as `--chlorofil-tile-*`; unset, the properties inherit from the page's CSS, else 288, 148 and 24.
 */
export interface TileOptions {
  readonly column?: number;
  readonly row?: number;
  readonly gap?: number;
  readonly maxCols?: number;
  readonly maxRows?: number;
  readonly packing?: TilePacking;
  readonly fit?: TileFit;
  readonly resize?: TileResize;
  readonly presets?: readonly TilePreset[];
  readonly scope?: TileScope;
  readonly clamp?: TileClamp;
  readonly storage?: TileStorage;
  /**
   * Responsive spans: name → least grid width in px (or `{ min, maxCols }`); `true` =
   * `DEFAULT_TILE_BREAKPOINTS`; absent = none.
   */
  readonly breakpoints?:
    | true
    | Readonly<Record<string, number | { readonly min: number; readonly maxCols?: number }>>;
}

/** `TileOptions` with every default filled in; geometry stays unset unless given (CSS inherits). */
export interface TileConfig {
  readonly column?: number;
  readonly row?: number;
  readonly gap?: number;
  readonly maxCols: number;
  readonly maxRows: number;
  readonly packing: TilePacking;
  readonly fit: TileFit;
  readonly resize: Required<TileResize>;
  readonly presets: readonly TilePreset[];
  readonly scope: { readonly layouts: readonly string[]; readonly docked: boolean };
  readonly clamp: TileClamp;
  readonly storage: TileStorage;
  /** Smallest `min` first; empty without the option. */
  readonly breakpoints: readonly TileBreakpoint[];
}

/** Where a tile renders; `breakpoint` is the grid's active one (absent = `base`). */
export interface TileGrid {
  readonly layout: string;
  readonly options?: CardLayoutOptions | undefined;
  readonly docked?: boolean;
  readonly breakpoint?: string | undefined;
}

/** The largest span on either axis. */
export const TILE_SPAN_MAX = 6;

/** The CSS fallbacks of the grid geometry in px. */
export const TILE_GEOMETRY = { column: 288, row: 148, gap: 24 } as const;

/** A tile's span when nothing sets one (288×320 px). */
export const DEFAULT_TILE_SPAN: TileSpan = { cols: 1, rows: 2 };

/** The shorthand `thumbnailSize` as a span. */
export const LEGACY_TILE_SPANS: Readonly<Record<ThumbnailSize, TileSpan>> = {
  compact: { cols: 1, rows: 1 },
  regular: { cols: 1, rows: 2 },
  wide: { cols: 2, rows: 2 },
};

export const DEFAULT_TILE_PRESETS: readonly TilePreset[] = [
  { label: "Small", cols: 1, rows: 1 },
  { label: "Medium", cols: 1, rows: 2 },
  { label: "Tall", cols: 1, rows: 3 },
  { label: "Wide", cols: 2, rows: 2 },
  { label: "Large", cols: 2, rows: 3 },
  { label: "Banner", cols: 3, rows: 1 },
];

const isSpanAxis = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= TILE_SPAN_MAX;

const isPx = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** Whether `value` is a span: integer `cols` and `rows`, each 1–6. */
export function isTileSpan(value: unknown): value is TileSpan {
  return isPlainObject(value) && isSpanAxis(value["cols"]) && isSpanAxis(value["rows"]);
}

export function isTileShape(value: unknown): value is TileShape {
  return typeof value === "string" && (TILE_SHAPES as readonly string[]).includes(value);
}

/** Whether `name` can name a breakpoint: lower-case, 1–32 chars, not `base`. */
export function isBreakpointName(name: unknown): name is string {
  return (
    typeof name === "string" && name !== BASE_BREAKPOINT && /^[a-z][a-z0-9-]{0,31}$/.test(name)
  );
}

export function isTileSpanLayer(value: unknown): value is TileSpanLayer {
  if (!isTileSpan(value)) return false;
  const bp = (value as { readonly bp?: unknown }).bp;
  return (
    bp === undefined ||
    (isPlainObject(bp) &&
      Object.entries(bp).every(([name, span]) => isBreakpointName(name) && isTileSpan(span)))
  );
}

/** `layer`'s `bp` rebuilt from its known fields, or none when it has no entry. */
function bpOf(layer: TileSpanLayer): { bp?: Readonly<Record<string, TileSpan>> } {
  const entries = Object.entries(layer.bp ?? {});
  if (entries.length === 0) return {};
  return {
    bp: Object.fromEntries(entries.map(([name, s]) => [name, { cols: s.cols, rows: s.rows }])),
  };
}

/** A span layer rebuilt from its known fields. */
export function spanLayerOf(layer: TileSpanLayer): TileSpanLayer {
  return { cols: layer.cols, rows: layer.rows, ...bpOf(layer) };
}

/** A stored override (`CardNode.tile`) rebuilt from its known fields, or why it is invalid. */
export function parseTileSpan(raw: unknown): TileOverride | string {
  if (!isTileSpan(raw)) return "tile is not { cols, rows } of integers 1–6";
  if (!isTileSpanLayer(raw)) return "tile.bp is not a map of breakpoint names to { cols, rows }";
  const shape = (raw as { readonly shape?: unknown }).shape;
  if (shape !== undefined && !isTileShape(shape)) {
    return "tile.shape is not rect, circle, pill or hexagon";
  }
  return { ...spanLayerOf(raw), ...(shape ? { shape } : {}) };
}

export function sameSpan(a: TileSpan | undefined, b: TileSpan | undefined): boolean {
  return a?.cols === b?.cols && a?.rows === b?.rows;
}

export function sameTileOverride(
  a: TileOverride | undefined,
  b: TileOverride | undefined,
): boolean {
  if (!a || !b) return a === b;
  if (!sameSpan(a, b) || a.shape !== b.shape) return false;
  const ka = Object.keys(a.bp ?? {});
  const kb = Object.keys(b.bp ?? {});
  return ka.length === kb.length && ka.every((k) => sameSpan(a.bp?.[k], b.bp?.[k]));
}

/** Whether two resolved tiles draw the same. */
export function sameResolvedTile(a: ResolvedTile, b: ResolvedTile): boolean {
  return (
    sameSpan(a, b) &&
    (a.shape ?? "rect") === (b.shape ?? "rect") &&
    (a.breakpoint ?? BASE_BREAKPOINT) === (b.breakpoint ?? BASE_BREAKPOINT)
  );
}

/**
 * `tiles.breakpoints` resolved, smallest `min` first; entries with a bad name or `min` are dropped,
 * a bad `maxCols` is ignored.
 */
function breakpointsOf(raw: unknown): readonly TileBreakpoint[] {
  const map: Readonly<Record<string, unknown>> =
    raw === true ? DEFAULT_TILE_BREAKPOINTS : isPlainObject(raw) ? raw : {};
  const out: TileBreakpoint[] = [];
  for (const [name, value] of Object.entries(map)) {
    if (!isBreakpointName(name)) continue;
    const entry: Readonly<Record<string, unknown>> | undefined =
      typeof value === "number" ? { min: value } : isPlainObject(value) ? value : undefined;
    const min = entry?.["min"];
    if (typeof min !== "number" || !Number.isFinite(min) || min < 0) continue;
    const maxCols = entry?.["maxCols"];
    out.push({ name, min, ...(isSpanAxis(maxCols) ? { maxCols } : {}) });
  }
  return out.sort((a, b) => a.min - b.min);
}

/** The breakpoint a grid `width` px wide is at: the largest whose `min` it reaches, else `base`. */
export function tileBreakpointAt(config: TileConfig, width: number | undefined): string {
  if (width === undefined || !Number.isFinite(width)) return BASE_BREAKPOINT;
  let at = BASE_BREAKPOINT;
  for (const b of config.breakpoints) if (width >= b.min) at = b.name;
  return at;
}

export function isKnownBreakpoint(config: TileConfig, name: string): boolean {
  return name === BASE_BREAKPOINT || config.breakpoints.some((b) => b.name === name);
}

/**
 * The breakpoint `grid`'s spans resolve at: `base` for a `canvas` grid and for a name the mount
 * does not configure.
 */
export function gridBreakpoint(config: TileConfig, grid: TileGrid): string {
  const at = grid.breakpoint;
  if (!at || grid.layout === "canvas" || !isKnownBreakpoint(config, at)) return BASE_BREAKPOINT;
  return at;
}

/** The fallback order at `breakpoint`: it, then each smaller one; empty for `base`. */
function breakpointChain(config: TileConfig, breakpoint: string): readonly TileBreakpoint[] {
  const i = config.breakpoints.findIndex((b) => b.name === breakpoint);
  return i < 0 ? [] : config.breakpoints.slice(0, i + 1).reverse();
}

/**
 * `layer`'s span at `breakpoint`: its entry there, else the next smaller breakpoint's, else its
 * base.
 */
export function spanAtBreakpoint(
  layer: TileSpanLayer,
  config: TileConfig,
  breakpoint: string,
): TileSpan {
  for (const b of breakpointChain(config, breakpoint)) {
    const entry = layer.bp?.[b.name];
    if (isTileSpan(entry)) return { cols: entry.cols, rows: entry.rows };
  }
  return { cols: layer.cols, rows: layer.rows };
}

/** The mount option with every key defaulted; values of the wrong kind fall back to the default. */
export function tileConfigOf(options?: TileOptions): TileConfig {
  const o: Readonly<Record<string, unknown>> = isPlainObject(options) ? options : {};
  const resize = isPlainObject(o["resize"]) ? o["resize"] : {};
  const scope = isPlainObject(o["scope"]) ? o["scope"] : {};
  const flag = (value: unknown) => (typeof value === "boolean" ? value : true);
  const max = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(TILE_SPAN_MAX, Math.max(1, Math.floor(value)))
      : fallback;
  const presets = Array.isArray(o["presets"])
    ? o["presets"].filter(
        (p: unknown): p is TilePreset =>
          isTileSpan(p) &&
          isPlainObject(p) &&
          typeof p["label"] === "string" &&
          p["label"].trim() !== "",
      )
    : DEFAULT_TILE_PRESETS;
  const layouts = scope["layouts"];
  const { column, row, gap } = o;
  return {
    ...(isPx(column) ? { column } : {}),
    ...(isPx(row) ? { row } : {}),
    ...(typeof gap === "number" && Number.isFinite(gap) && gap >= 0 ? { gap } : {}),
    maxCols: max(o["maxCols"], 3),
    maxRows: max(o["maxRows"], 3),
    packing: o["packing"] === "dense" ? "dense" : "ordered",
    fit: o["fit"] === "none" ? "none" : "row",
    resize: {
      handle: flag(resize["handle"]),
      menu: flag(resize["menu"]),
      keys: flag(resize["keys"]),
    },
    presets,
    scope: {
      layouts:
        Array.isArray(layouts) && layouts.every((l) => typeof l === "string") ? layouts : ["grid"],
      docked: flag(scope["docked"]),
    },
    clamp: o["clamp"] === "keep" ? "keep" : "shrink",
    storage: o["storage"] === "parent" ? "parent" : "card",
    breakpoints: breakpointsOf(o["breakpoints"]),
  };
}

/** The names of a type's invalid tile fields. `tileShapes` must hold `tileShape`. */
export function typeTileProblems(def: Readonly<Record<string, unknown>>): string[] {
  const problems: string[] = [];
  if (def["tileSpan"] !== undefined && !isTileSpanLayer(def["tileSpan"])) {
    problems.push("tileSpan");
  }
  const shape = def["tileShape"];
  if (shape !== undefined && !isTileShape(shape)) problems.push("tileShape");
  const shapes = def["tileShapes"];
  if (
    shapes !== undefined &&
    !(
      Array.isArray(shapes) &&
      shapes.length > 0 &&
      shapes.every(isTileShape) &&
      new Set(shapes).size === shapes.length &&
      (shape === undefined || (isTileShape(shape) && shapes.includes(shape)))
    )
  ) {
    problems.push("tileShapes");
  }
  const limits = def["tileSpans"];
  if (
    limits !== undefined &&
    !(
      isPlainObject(limits) &&
      (limits["min"] === undefined || isTileSpan(limits["min"])) &&
      (limits["max"] === undefined || isTileSpan(limits["max"])) &&
      (limits["allowed"] === undefined ||
        (Array.isArray(limits["allowed"]) && limits["allowed"].every(isTileSpan)))
    )
  ) {
    problems.push("tileSpans");
  }
  if (def["resizable"] !== undefined && typeof def["resizable"] !== "boolean") {
    problems.push("resizable");
  }
  return problems;
}

/** Why a grid layout's tile options are invalid, or undefined. */
export function gridOptionsProblem(options: Readonly<Record<string, unknown>>): string | undefined {
  const { packing, fit, gap, maxCols, maxRows, spans, childSpans, childShapes } = options;
  if (packing !== undefined && packing !== "ordered" && packing !== "dense") {
    return "options.packing must be ordered or dense";
  }
  if (fit !== undefined && fit !== "none" && fit !== "row") {
    return "options.fit must be none or row";
  }
  const px = ["column", "row"].filter((k) => options[k] !== undefined && !isPx(options[k]));
  if (px.length > 0) return `options.${px.join(", options.")} must be a number of px above 0`;
  if (gap !== undefined && !(typeof gap === "number" && Number.isFinite(gap) && gap >= 0)) {
    return "options.gap must be a number of px, 0 or more";
  }
  if (
    (maxCols !== undefined && !isSpanAxis(maxCols)) ||
    (maxRows !== undefined && !isSpanAxis(maxRows))
  ) {
    return "options.maxCols and options.maxRows must be integers 1–6";
  }
  if (spans !== undefined && spans !== "on" && spans !== "off") {
    return "options.spans must be on or off";
  }
  if (
    childSpans !== undefined &&
    !(isPlainObject(childSpans) && Object.values(childSpans).every(isTileSpanLayer))
  ) {
    return "options.childSpans must map card ids to { cols, rows, bp? }";
  }
  if (
    childShapes !== undefined &&
    !(isPlainObject(childShapes) && Object.values(childShapes).every(isTileShape))
  ) {
    return "options.childShapes must map card ids to rect, circle, pill or hexagon";
  }
  return undefined;
}

/** The span layer a type asks for: its `tileSpan`, else its `thumbnailSize`, else 1×2. */
export function typeTileSpan(def?: {
  readonly tileSpan?: TileSpanLayer;
  readonly thumbnailSize?: ThumbnailSize;
}): TileSpanLayer {
  if (def?.tileSpan) return def.tileSpan;
  return def?.thumbnailSize ? LEGACY_TILE_SPANS[def.thumbnailSize] : DEFAULT_TILE_SPAN;
}

export function typeTileShape(def?: {
  readonly tileShape?: TileShape;
  readonly tileShapes?: readonly TileShape[];
}): TileShape {
  return def?.tileShape ?? def?.tileShapes?.[0] ?? "rect";
}

export function tileShapesOf(def?: {
  readonly tileShape?: TileShape;
  readonly tileShapes?: readonly TileShape[];
}): readonly TileShape[] {
  return def?.tileShapes?.length ? def.tileShapes : [typeTileShape(def)];
}

/**
 * The grid a card's children render in, read off the parent's data (`{ layout?, layoutOptions? }`).
 */
export function tileGridOf(parent: CardNode): TileGrid {
  const data = parent.data;
  if (!isPlainObject(data)) return { layout: "grid" };
  const { layout, layoutOptions } = data;
  return {
    layout: typeof layout === "string" ? layout : "grid",
    ...(isPlainObject(layoutOptions) ? { options: layoutOptions } : {}),
  };
}

/**
 * `data` with child `id`'s entry in the map `key` of its options set to `value`, or removed when
 * `value` is undefined.
 */
function withChildEntry(data: unknown, key: string, id: string, value: unknown): unknown {
  return withOption(data, key, (current) => {
    const { [id]: _old, ...others } = isPlainObject(current) ? current : {};
    return value === undefined ? others : { ...others, [id]: value };
  });
}

/**
 * `data` (a parent's, `{ layoutOptions? }`) with the map `key` of its options made by `change` from
 * the current one; an empty map and empty options go.
 */
export function withOption(
  data: unknown,
  key: string,
  change: (current: unknown) => Readonly<Record<string, unknown>>,
): unknown {
  const base = isPlainObject(data) ? data : {};
  const options = isPlainObject(base["layoutOptions"]) ? base["layoutOptions"] : {};
  const map = change(options[key]);
  const { [key]: _map, ...rest } = options;
  const nextOptions = Object.keys(map).length > 0 ? { ...rest, [key]: map } : rest;
  const { layoutOptions: _options, ...fields } = base;
  return Object.keys(nextOptions).length > 0 ? { ...fields, layoutOptions: nextOptions } : fields;
}

/** `data` with child `id`'s `childSpans` entry set to `span`, or removed when undefined. */
export function withChildSpan(data: unknown, id: string, span: TileSpanLayer | undefined): unknown {
  return withChildEntry(data, "childSpans", id, span && spanLayerOf(span));
}

/** `data` with child `id`'s `childShapes` entry set to `shape`, or removed when undefined. */
export function withChildShape(data: unknown, id: string, shape: TileShape | undefined): unknown {
  return withChildEntry(data, "childShapes", id, shape);
}

/** Whether tiles in `grid` honour spans; otherwise every tile is 1×2. A `canvas` always does. */
export function spansHonoured(config: TileConfig, grid: TileGrid): boolean {
  return (
    (grid.layout === "canvas" || config.scope.layouts.includes(grid.layout)) &&
    (!grid.docked || config.scope.docked) &&
    grid.options?.spans !== "off"
  );
}

/** The resolved bounds of a span; `allowed` absent = any within them. */
export interface ResolvedTileLimits {
  readonly min: TileSpan;
  readonly max: TileSpan;
  readonly allowed?: readonly TileSpan[];
}

/**
 * The limits a tile's span is clamped to: the smallest of the type's, the container's, the mount's
 * and the breakpoint's maxima (the active one's `maxCols`, else the next smaller one's); the type's
 * minimum, never above that; `allowed` the type's list within them.
 */
export function tileLimits(
  def: { readonly tileSpans?: TileSpanLimits } | undefined,
  config: TileConfig,
  grid: TileGrid,
): ResolvedTileLimits {
  const limits = def?.tileSpans;
  const capped = breakpointChain(config, gridBreakpoint(config, grid)).find(
    (b) => b.maxCols !== undefined,
  );
  const max = {
    cols: Math.min(
      limits?.max?.cols ?? TILE_SPAN_MAX,
      grid.options?.maxCols ?? TILE_SPAN_MAX,
      config.maxCols,
      capped?.maxCols ?? TILE_SPAN_MAX,
    ),
    rows: Math.min(
      limits?.max?.rows ?? TILE_SPAN_MAX,
      grid.options?.maxRows ?? TILE_SPAN_MAX,
      config.maxRows,
    ),
  };
  const min = {
    cols: Math.min(limits?.min?.cols ?? 1, max.cols),
    rows: Math.min(limits?.min?.rows ?? 1, max.rows),
  };
  const allowed = limits?.allowed?.filter((span) => spanFits(span, { min, max }));
  return { min, max, ...(allowed && limits?.allowed?.length ? { allowed } : {}) };
}

export function spanFits(span: TileSpan, limits: ResolvedTileLimits): boolean {
  const { min, max, allowed } = limits;
  if (
    span.cols < min.cols ||
    span.cols > max.cols ||
    span.rows < min.rows ||
    span.rows > max.rows
  ) {
    return false;
  }
  return !allowed || allowed.some((a) => sameSpan(a, span));
}

/**
 * `span` held within `limits`; with an `allowed` list, the allowed span nearest to it (fewest
 * tracks off, the first on a tie). An `allowed` list nothing fits is ignored.
 */
export function clampTileSpan(span: TileSpan, limits: ResolvedTileLimits): TileSpan {
  const { min, max, allowed } = limits;
  const clamped = {
    cols: Math.min(max.cols, Math.max(min.cols, span.cols)),
    rows: Math.min(max.rows, Math.max(min.rows, span.rows)),
  };
  if (!allowed || allowed.length === 0 || allowed.some((a) => sameSpan(a, clamped))) return clamped;
  const off = (a: TileSpan) => Math.abs(a.cols - span.cols) + Math.abs(a.rows - span.rows);
  return allowed.reduce((best, a) => (off(a) < off(best) ? a : best));
}

/** The first present of the card's override, its parent's `childSpans` entry, the type's. */
export function tileSpanLayerOf(
  node: CardNode,
  def: { readonly tileSpan?: TileSpanLayer; readonly thumbnailSize?: ThumbnailSize } | undefined,
  grid: TileGrid,
): TileSpanLayer {
  const entry = grid.options?.childSpans?.[node.id];
  return node.tile ?? (isTileSpan(entry) ? entry : typeTileSpan(def));
}

/** The span asked for before clamping, read at the grid's breakpoint (`base` without `config`). */
export function requestedTileSpan(
  node: CardNode,
  def: { readonly tileSpan?: TileSpanLayer; readonly thumbnailSize?: ThumbnailSize } | undefined,
  grid: TileGrid,
  config?: TileConfig,
): TileSpan {
  const layer = tileSpanLayerOf(node, def, grid);
  if (!config) return { cols: layer.cols, rows: layer.rows };
  return spanAtBreakpoint(layer, config, gridBreakpoint(config, grid));
}

/**
 * `span` on a grid of `columns` tracks: `shrink` narrows it to them (at least 1); with `keep`, or
 * `columns` unknown, it is unchanged and the grid overflows.
 */
export function fitTileColumns(
  span: TileSpan,
  columns: number | undefined,
  clamp: TileClamp,
): TileSpan {
  if (clamp !== "shrink" || columns === undefined || !Number.isFinite(columns)) return span;
  const fit = Math.max(1, Math.floor(columns));
  return span.cols > fit ? { cols: fit, rows: span.rows } : span;
}

/**
 * A tile's span, the one resolution all shells and `workspace.card.setTile` use: 1×2 where `grid`
 * does not honour spans; else the first layer present at the grid's breakpoint, held within
 * `tileLimits` and fitted to `columns`.
 */
export function resolveTileSpan(
  node: CardNode,
  def:
    | {
        readonly tileSpan?: TileSpanLayer;
        readonly tileSpans?: TileSpanLimits;
        readonly thumbnailSize?: ThumbnailSize;
      }
    | undefined,
  config: TileConfig,
  grid: TileGrid,
  columns?: number,
): TileSpan {
  if (!spansHonoured(config, grid)) return DEFAULT_TILE_SPAN;
  const span = clampTileSpan(
    requestedTileSpan(node, def, grid, config),
    tileLimits(def, config, grid),
  );
  return fitTileColumns(span, columns, config.clamp);
}

/**
 * A tile's shape: `rect` where `grid` does not honour spans; else the first of the card's
 * `tile.shape`, the container's `childShapes` entry and the type's that the type allows, else
 * `rect`.
 */
export function resolveTileShape(
  node: CardNode,
  def: { readonly tileShape?: TileShape; readonly tileShapes?: readonly TileShape[] } | undefined,
  config: TileConfig,
  grid: TileGrid,
): TileShape {
  if (!spansHonoured(config, grid)) return "rect";
  const allowed = tileShapesOf(def);
  const entry = grid.options?.childShapes?.[node.id];
  const layers = [node.tile?.shape, entry, typeTileShape(def)];
  return layers.find((s): s is TileShape => isTileShape(s) && allowed.includes(s)) ?? "rect";
}

/** How far a shaped tile's surface sits in from its box, in px. */
export const TILE_SHAPE_INSET = 3;

/** The safe box's inset per unit of the surface's side (1 − 1/√2) / 2, rounded up. */
const ROUND_SAFE = 0.1465;

/**
 * The safe box of `shape` in a frame `width` × `height` px: px from each edge to the largest
 * centred box inside the shape's surface. `circle` is an ellipse, `pill` has round ends on its
 * short side, `hexagon` is flat top and bottom. The shells' frame padding (`tileShapeFrame`) is the
 * same in CSS.
 */
export function tileSafeInsets(
  shape: TileShape,
  width: number,
  height: number,
): { top: number; right: number; bottom: number; left: number } {
  const inner = (side: number) => Math.max(0, side - 2 * TILE_SHAPE_INSET);
  const round = (side: number) => Math.ceil(TILE_SHAPE_INSET + ROUND_SAFE * inner(side));
  const box = (y: number, x: number) => ({ top: y, right: x, bottom: y, left: x });
  switch (shape) {
    case "circle":
      return box(round(height), round(width));
    case "pill": {
      const d = round(Math.min(width, height));
      return box(d, d);
    }
    case "hexagon":
      return box(TILE_SHAPE_INSET, Math.ceil(TILE_SHAPE_INSET + 0.25 * inner(width)));
    default:
      return box(0, 0);
  }
}

/**
 * The spans a grid of `columns` tracks draws its tiles at, in order, under `fit: "row"`: tiles fill
 * row bands left to right; the first tile of a band sets its height, and each further one is drawn
 * at that height and at most the columns still free. Every band is full width but the last, so the
 * grid has no holes. With `columns` unknown the spans come back as they are.
 */
export function fitTileRows<T extends TileSpan>(
  spans: readonly T[],
  columns: number | undefined,
): readonly T[] {
  if (columns === undefined || !Number.isFinite(columns)) return spans;
  const width = Math.max(1, Math.floor(columns));
  let free = 0;
  let height = 0;
  return spans.map((span) => {
    if (free === 0) {
      free = width;
      height = span.rows;
    }
    const cols = Math.min(span.cols, free);
    free -= cols;
    return cols === span.cols && height === span.rows ? span : { ...span, cols, rows: height };
  });
}

/**
 * The body class of a span: one summary line on a 1-row tile, the wide icon grid from 2 columns.
 */
export function tileSizeClass(span: TileSpan): ThumbnailSize {
  if (span.rows === 1) return "compact";
  return span.cols >= 2 ? "wide" : "regular";
}
