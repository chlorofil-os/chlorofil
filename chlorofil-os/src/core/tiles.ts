/**
 * Tile spans (decisions 211–214, spec 02-card-types §1, 03-views §3.1, DS §2.4.2): a tile in a grid
 * spans `cols` columns × `rows` row units. Pure, no DOM. Configuration resolves in layers, each
 * over the one before: the framework defaults, the mount option `tiles` (`TileOptions`, resolved
 * by `tileConfigOf`), the card type (`tileSpan`, `tileSpans`, `resizable`, the shorthand
 * `thumbnailSize`), the container's grid layout options (`CardLayoutOptions` `packing`, `fit`,
 * `column`, `row`, `gap`, `maxCols`, `maxRows`, `spans`, `childSpans`) and the card's own override
 * (`CardNode.tile`, or its entry in the parent's `childSpans`). `resolveTileSpan` is the one
 * resolution all shells and `workspace.card.setTile` use; `fitTileRows` the row fit a grid applies
 * over its tiles' spans (decision 217).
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

/** What a card type can be sized to (spec 02-card-types §2.1 `tileSpans`). */
export interface TileSpanLimits {
  readonly min?: TileSpan;
  readonly max?: TileSpan;
  /** When given, only these spans (within `min` and `max`). */
  readonly allowed?: readonly TileSpan[];
}

/** One entry of the card menu's Size list. */
export interface TilePreset extends TileSpan {
  readonly label: string;
}

/**
 * `grid-auto-flow: row` (tree order, gaps kept) or `row dense` (gaps filled; visual order may
 * differ).
 */
export type TilePacking = "ordered" | "dense";

/**
 * How a grid draws its tiles' spans across a row (decision 217): `row` (the default) in row bands,
 * each tile narrowed to the band's free columns and drawn at the band's height; `none` as resolved
 * (a tile too wide for the row's free columns wraps, leaving a hole).
 */
export type TileFit = "none" | "row";

/** On a grid narrower than a span: shrink it to the columns that fit, or keep it and scroll. */
export type TileClamp = "shrink" | "keep";

/** Where an override is stored: on the card, or in its parent's `childSpans`. */
export type TileStorage = "card" | "parent";

/** Which resize affordances exist (handle, keys, menu). */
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
 * The mount option `tiles` (decision 212, `ShellOptions.tiles`). Geometry in px (`column`, `row`,
 * `gap`), when given, goes on the mount as `--chlorofil-tile-column`, `-row`, `-gap`; unset, the
 * properties inherit from the page's CSS, else 288, 148 and 24.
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
}

/** Where a tile renders: the layout, the container's options, whether in the dock. */
export interface TileGrid {
  readonly layout: string;
  readonly options?: CardLayoutOptions | undefined;
  readonly docked?: boolean;
}

/** The largest span on either axis. */
export const TILE_SPAN_MAX = 6;

/** The CSS fallbacks of the grid geometry in px (DS §2.4.2). */
export const TILE_GEOMETRY = { column: 288, row: 148, gap: 24 } as const;

/** A tile's span when nothing sets one: one column, two row units (288×320). */
export const DEFAULT_TILE_SPAN: TileSpan = { cols: 1, rows: 2 };

/** The shorthand `thumbnailSize` as a span (decision 213). */
export const LEGACY_TILE_SPANS: Readonly<Record<ThumbnailSize, TileSpan>> = {
  compact: { cols: 1, rows: 1 },
  regular: { cols: 1, rows: 2 },
  wide: { cols: 2, rows: 2 },
};

/** The default Size presets (the card menu). */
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

/**
 * A stored span (`CardNode.tile`, a `childSpans` entry) rebuilt from its known fields, or why not.
 */
export function parseTileSpan(raw: unknown): TileSpan | string {
  if (!isTileSpan(raw)) return "tile is not { cols, rows } of integers 1–6";
  return { cols: raw.cols, rows: raw.rows };
}

/** Whether two spans are equal. */
export function sameSpan(a: TileSpan | undefined, b: TileSpan | undefined): boolean {
  return a?.cols === b?.cols && a?.rows === b?.rows;
}

/**
 * The mount option resolved (decision 212): every key defaulted; values of the wrong kind fall
 * back to the default (`maxCols` / `maxRows` held within 1–6, presets of the wrong shape dropped).
 */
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
  };
}

/**
 * Why a type's `tileSpan`, `tileSpans` or `resizable` is invalid (checked at registration, spec
 * 02-card-types §2.1); empty when they are valid or absent.
 */
export function typeTileProblems(def: Readonly<Record<string, unknown>>): string[] {
  const problems: string[] = [];
  if (def["tileSpan"] !== undefined && !isTileSpan(def["tileSpan"])) problems.push("tileSpan");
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

/**
 * Why a grid layout's tile options are invalid (spec 03-views §3.1), or undefined: `packing`
 * `ordered` | `dense`, `fit` `none` | `row`, `column` / `row` px above 0, `gap` px ≥ 0, `maxCols` /
 * `maxRows` integers 1–6, `spans` `on` | `off`, `childSpans` a map of card id to span.
 */
export function gridOptionsProblem(options: Readonly<Record<string, unknown>>): string | undefined {
  const { packing, fit, gap, maxCols, maxRows, spans, childSpans } = options;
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
    !(isPlainObject(childSpans) && Object.values(childSpans).every(isTileSpan))
  ) {
    return "options.childSpans must map card ids to { cols, rows }";
  }
  return undefined;
}

/**
 * The span a type asks for: its `tileSpan`, else its shorthand `thumbnailSize`, else 1×2 (decision
 * 213).
 */
export function typeTileSpan(def?: {
  readonly tileSpan?: TileSpan;
  readonly thumbnailSize?: ThumbnailSize;
}): TileSpan {
  if (def?.tileSpan) return def.tileSpan;
  return def?.thumbnailSize ? LEGACY_TILE_SPANS[def.thumbnailSize] : DEFAULT_TILE_SPAN;
}

/**
 * The grid a card's children render in, read off the parent's data (the container's and the bins'
 * shape, `{ layout?, layoutOptions? }`): `layout` default `grid`.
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
 * `data` (a parent's, `{ layoutOptions? }`) with child `id`'s `childSpans` entry set to `span`, or
 * removed when `span` is undefined (an empty map and empty options go too).
 */
export function withChildSpan(data: unknown, id: string, span: TileSpan | undefined): unknown {
  const base = isPlainObject(data) ? data : {};
  const options = isPlainObject(base["layoutOptions"]) ? base["layoutOptions"] : {};
  const { [id]: _old, ...others } = isPlainObject(options["childSpans"])
    ? options["childSpans"]
    : {};
  const childSpans = span ? { ...others, [id]: { cols: span.cols, rows: span.rows } } : others;
  const { childSpans: _map, ...rest } = options;
  const nextOptions = Object.keys(childSpans).length > 0 ? { ...rest, childSpans } : rest;
  const { layoutOptions: _options, ...fields } = base;
  return Object.keys(nextOptions).length > 0 ? { ...fields, layoutOptions: nextOptions } : fields;
}

/**
 * Whether tiles in `grid` honour spans (decision 211): its layout is in `scope.layouts`, a docked
 * container's grid only with `scope.docked`, and the container's `spans` is not `off`. Otherwise
 * every tile is 1×2.
 */
export function spansHonoured(config: TileConfig, grid: TileGrid): boolean {
  return (
    config.scope.layouts.includes(grid.layout) &&
    (!grid.docked || config.scope.docked) &&
    grid.options?.spans !== "off"
  );
}

/** The resolved bounds of a span: `min`, `max` and the `allowed` list (none = any within them). */
export interface ResolvedTileLimits {
  readonly min: TileSpan;
  readonly max: TileSpan;
  readonly allowed?: readonly TileSpan[];
}

/**
 * The limits a tile's span is clamped to (decision 211): the largest the type's `tileSpans.max`,
 * the container's `maxCols` / `maxRows` and the mount's allow; the smallest the type's
 * `tileSpans.min` (never above that max); `allowed` the type's list within them.
 */
export function tileLimits(
  def: { readonly tileSpans?: TileSpanLimits } | undefined,
  config: TileConfig,
  grid: TileGrid,
): ResolvedTileLimits {
  const limits = def?.tileSpans;
  const max = {
    cols: Math.min(
      limits?.max?.cols ?? TILE_SPAN_MAX,
      grid.options?.maxCols ?? TILE_SPAN_MAX,
      config.maxCols,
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
  const within = (s: TileSpan) =>
    s.cols >= min.cols && s.cols <= max.cols && s.rows >= min.rows && s.rows <= max.rows;
  const allowed = limits?.allowed?.filter(within);
  return { min, max, ...(allowed && limits?.allowed?.length ? { allowed } : {}) };
}

/** Whether `span` lies within `limits` (and is one of `allowed`, when given). */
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
 * `span` held within `limits`: each axis clamped to [min, max]; with an `allowed` list, the allowed
 * span nearest to it (fewest tracks off, the first on a tie); an `allowed` list nothing fits is
 * ignored.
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

/**
 * The span asked for before clamping: the card's override, its parent's `childSpans` entry, the
 * type's.
 */
export function requestedTileSpan(
  node: CardNode,
  def: { readonly tileSpan?: TileSpan; readonly thumbnailSize?: ThumbnailSize } | undefined,
  grid: TileGrid,
): TileSpan {
  const entry = grid.options?.childSpans?.[node.id];
  return node.tile ?? (isTileSpan(entry) ? entry : typeTileSpan(def));
}

/**
 * The column span a tile takes on a grid of `columns` tracks: with `clamp: "shrink"` at most
 * `columns` (at least 1); with `keep` (or `columns` unknown) unchanged, so the grid overflows.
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
 * A tile's span (decision 211): 1×2 where `grid` does not honour spans; else the card's override →
 * the container's `childSpans` entry → the type's `tileSpan` (or `thumbnailSize`) → 1×2, clamped by
 * the type's `tileSpans`, the container's and the mount's maxima, then fitted to the grid's
 * `columns` by `clamp`.
 */
export function resolveTileSpan(
  node: CardNode,
  def:
    | {
        readonly tileSpan?: TileSpan;
        readonly tileSpans?: TileSpanLimits;
        readonly thumbnailSize?: ThumbnailSize;
      }
    | undefined,
  config: TileConfig,
  grid: TileGrid,
  columns?: number,
): TileSpan {
  if (!spansHonoured(config, grid)) return DEFAULT_TILE_SPAN;
  const span = clampTileSpan(requestedTileSpan(node, def, grid), tileLimits(def, config, grid));
  return fitTileColumns(span, columns, config.clamp);
}

/**
 * The spans a grid of `columns` tracks draws its tiles at, in order, under `fit: "row"` (decision
 * 217): tiles fill row bands left to right; a band starts with the next tile once the one before
 * is full, takes that tile's rows as its height and its columns (at most `columns`), and each
 * further tile in it is drawn at the band's height and at most the columns still free. Every band
 * is full width but the last, so the grid has no holes. Stored spans are untouched; with
 * `columns` unknown the spans come back as they are.
 */
export function fitTileRows(
  spans: readonly TileSpan[],
  columns: number | undefined,
): readonly TileSpan[] {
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
    return cols === span.cols && height === span.rows ? span : { cols, rows: height };
  });
}

/**
 * The body class of a span (one summary line on a 1-row tile, the wide icon grid from 2 columns).
 */
export function tileSizeClass(span: TileSpan): ThumbnailSize {
  if (span.rows === 1) return "compact";
  return span.cols >= 2 ? "wide" : "regular";
}
