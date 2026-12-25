/**
 * The `canvas` layout (decisions 254, 255; spec 03-views §3.1): each child tile at a stored cell
 * in its parent's `layoutOptions.positions`, overlap allowed and stacked by `z`. Pure, no DOM.
 * `canvasPlacements` is the one resolution of every shell and `workspace.card.setPosition`: the
 * stored cells, and for the children without one an auto-placed cell (drawn only).
 */
import { isPlainObject } from "./jsonSchema";
import type { CardId } from "./model";
import type { TileSpan } from "./tiles";

/** A stored canvas position: grid cells from the top-left, and the stacking order. */
export interface CanvasPosition {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

/** The largest `x` or `y` a position may have. */
export const CANVAS_MAX = 999;

/** How many columns wide auto-placement fills a row before it starts the next one. */
export const CANVAS_AUTO_COLUMNS = 4;

/** A child's drawn place on a canvas. */
export interface CanvasPlacement {
  readonly id: CardId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly span: TileSpan;
  /** False while the child has no stored position (auto-placed). */
  readonly stored: boolean;
}

const isCell = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= CANVAS_MAX;

/** Whether `value` is a stored position: integer `x`, `y` 0–999, `z` an integer ≥ 0 when given. */
export function isCanvasPosition(value: unknown): value is CanvasPosition {
  if (!isPlainObject(value) || !isCell(value["x"]) || !isCell(value["y"])) return false;
  const z = value["z"];
  return z === undefined || (typeof z === "number" && Number.isInteger(z) && z >= 0);
}

/** Why a layout's `positions` option is invalid, or undefined. */
export function canvasOptionsProblem(
  options: Readonly<Record<string, unknown>>,
): string | undefined {
  const { positions } = options;
  if (
    positions !== undefined &&
    !(isPlainObject(positions) && Object.values(positions).every(isCanvasPosition))
  ) {
    return "options.positions must map card ids to { x, y, z? } of integers (x, y 0–999)";
  }
  return undefined;
}

/** The `positions` of a layout's options, `{}` when it has none or they are of the wrong shape. */
export function canvasPositionsOf(options: unknown): Readonly<Record<string, CanvasPosition>> {
  const positions = isPlainObject(options) ? options["positions"] : undefined;
  if (!isPlainObject(positions)) return {};
  const out: Record<string, CanvasPosition> = {};
  for (const [id, value] of Object.entries(positions)) {
    if (isCanvasPosition(value)) out[id] = value;
  }
  return out;
}

/**
 * Where `items` draw (decision 254), in their order: a stored position as stored; then each item
 * without one at the first free cell, row by row and `CANVAS_AUTO_COLUMNS` wide (its own width
 * when wider), whose span covers no stored tile and no earlier auto-placed one, at `z` 0.
 */
export function canvasPlacements(
  items: readonly { readonly id: CardId; readonly span: TileSpan }[],
  positions: Readonly<Record<string, CanvasPosition>>,
): readonly CanvasPlacement[] {
  const taken = new Set<string>();
  const occupy = (x: number, y: number, span: TileSpan) => {
    for (let dy = 0; dy < span.rows; dy++) {
      for (let dx = 0; dx < span.cols; dx++) taken.add(`${x + dx},${y + dy}`);
    }
  };
  const free = (x: number, y: number, span: TileSpan) => {
    for (let dy = 0; dy < span.rows; dy++) {
      for (let dx = 0; dx < span.cols; dx++) if (taken.has(`${x + dx},${y + dy}`)) return false;
    }
    return true;
  };
  for (const { id, span } of items) {
    const at = Object.hasOwn(positions, id) ? positions[id] : undefined;
    if (at) occupy(at.x, at.y, span);
  }
  return items.map(({ id, span }) => {
    const at = Object.hasOwn(positions, id) ? positions[id] : undefined;
    if (at) return { id, x: at.x, y: at.y, z: at.z ?? 0, span, stored: true };
    const width = Math.max(CANVAS_AUTO_COLUMNS, span.cols);
    for (let y = 0; y <= CANVAS_MAX; y++) {
      for (let x = 0; x + span.cols <= width; x++) {
        if (!free(x, y, span)) continue;
        occupy(x, y, span);
        return { id, x, y, z: 0, span, stored: false };
      }
    }
    return { id, x: 0, y: 0, z: 0, span, stored: false };
  });
}

/** The cells `placements` cover: the right-most column edge and the bottom row edge. */
export function canvasExtent(placements: readonly CanvasPlacement[]): {
  readonly cols: number;
  readonly rows: number;
} {
  let cols = 0;
  let rows = 0;
  for (const p of placements) {
    cols = Math.max(cols, p.x + p.span.cols);
    rows = Math.max(rows, p.y + p.span.rows);
  }
  return { cols, rows };
}

/**
 * The `z` a move gives `id` (decision 255): one above the highest other stored `z`; its own when
 * it is already above every other one.
 */
export function raisedZ(
  positions: Readonly<Record<string, CanvasPosition>>,
  id: CardId,
  live: ReadonlySet<CardId>,
): number {
  let top = -1;
  for (const [other, at] of Object.entries(positions)) {
    if (other !== id && live.has(other)) top = Math.max(top, at.z ?? 0);
  }
  const own = Object.hasOwn(positions, id) ? positions[id]?.z : undefined;
  return own !== undefined && own > top ? own : top + 1;
}

/**
 * `data` (a parent's, `{ layoutOptions? }`) with child `id`'s `positions` entry set to `at`, or
 * removed when `at` is undefined; entries of ids not in `live` dropped, an empty map and empty
 * options removed.
 */
export function withChildPosition(
  data: unknown,
  id: CardId,
  at: CanvasPosition | undefined,
  live: ReadonlySet<CardId>,
): unknown {
  const base = isPlainObject(data) ? data : {};
  const options = isPlainObject(base["layoutOptions"]) ? base["layoutOptions"] : {};
  const kept = Object.entries(canvasPositionsOf(options)).filter(
    ([other]) => other !== id && live.has(other),
  );
  const positions: Record<string, CanvasPosition> = Object.fromEntries(kept);
  if (at) positions[id] = at.z === undefined ? { x: at.x, y: at.y } : { x: at.x, y: at.y, z: at.z };
  const { positions: _map, ...rest } = options;
  const nextOptions = Object.keys(positions).length > 0 ? { ...rest, positions } : rest;
  const { layoutOptions: _options, ...fields } = base;
  return Object.keys(nextOptions).length > 0 ? { ...fields, layoutOptions: nextOptions } : fields;
}
