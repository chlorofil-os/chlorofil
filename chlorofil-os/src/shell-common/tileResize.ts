/**
 * A tile's resize handle (decisions 211, 214; spec 05-shell §1.6, DS §2.4.2), one behaviour both
 * shells attach to a corner grip on a tile frame. Shown where the tile can be resized: the mount's
 * `tiles.resize.handle`, a type not `resizable: false`, a grid that honours spans and a
 * `workspace.card.setTile` the registry accepts. A pointer drag snaps the tile's box to whole
 * tracks of its grid (the column, row and gap its computed style has) within the resolved limits
 * (the type's `tileSpans`, the container's and the mount's maxima, the grid's columns) and shows
 * the snapped span as a dashed outline with a "2×1" label in the top layer (no layout shift); the
 * release saves it with one `commit` (none when unchanged), Escape cancels. With
 * `tiles.resize.keys`, Shift+arrows on the focused handle step the columns (←/→) and rows (↑/↓)
 * by one within the same limits, each step one `commit`. The handle never starts a card drag
 * (`data-no-drag`, its pointer presses and clicks stop at it).
 */
import {
  type CardNode,
  clampTileSpan,
  getCardType,
  type ResolvedTileLimits,
  sameSpan,
  spansHonoured,
  TILE_GEOMETRY,
  type TileConfig,
  type TileGrid,
  tileLimits,
  type TileSpan,
} from "@/core";
import { tileResizeLabel, tileResizeOutline } from "./classes";
import { fill, type ShellStrings } from "./strings";
import { gridColumnsOf } from "./tiles";

/** The tool a resize calls. */
export const TILE_RESIZE_TOOL = "workspace.card.setTile";

/** The attribute on a tile's resize handle; `data-resizing="true"` while a drag runs. */
export const TILE_RESIZE_ATTR = "data-tile-resize";

/** The attribute on the outline layer a drag shows. */
export const TILE_RESIZE_OUTLINE_ATTR = "data-tile-resize-outline";

/** A grid's tracks in px: column width, row unit, the gaps between them. */
export interface TileGeometry {
  readonly column: number;
  readonly row: number;
  readonly columnGap: number;
  readonly rowGap: number;
}

/**
 * Whether `node`'s tile in `grid` shows a resize handle: in a tile grid, `tiles.resize.handle` on,
 * its type not `resizable: false`, the grid honouring spans, and `accepts` (the registry's check of
 * `workspace.card.setTile {cardId}`) true, so a locked card or bin item has none.
 */
export function tileHandleShown(
  tiles: TileConfig,
  node: CardNode,
  grid: TileGrid | undefined,
  accepts: (args: { cardId: string }) => boolean,
): boolean {
  if (!grid || !tiles.resize.handle) return false;
  if (getCardType(node.type)?.resizable === false) return false;
  if (!spansHonoured(tiles, grid)) return false;
  return accepts({ cardId: node.id });
}

/** The limits `node`'s tile is resized within in `grid` (core `tileLimits`). */
export function tileResizeLimits(
  tiles: TileConfig,
  node: CardNode,
  grid: TileGrid,
): ResolvedTileLimits {
  return tileLimits(getCardType(node.type), tiles, grid);
}

/**
 * `limits` held to a grid of `columns` tracks: the largest and smallest column count at most
 * `columns`, the `allowed` spans that fit (none fitting drops the list).
 */
export function limitsWithin(
  limits: ResolvedTileLimits,
  columns: number | undefined,
): ResolvedTileLimits {
  if (columns === undefined || !Number.isFinite(columns)) return limits;
  const fit = Math.max(1, Math.floor(columns));
  const max = { cols: Math.min(limits.max.cols, fit), rows: limits.max.rows };
  const min = { cols: Math.min(limits.min.cols, max.cols), rows: limits.min.rows };
  const allowed = limits.allowed?.filter((a) => a.cols <= max.cols && a.cols >= min.cols);
  return { min, max, ...(allowed && allowed.length > 0 ? { allowed } : {}) };
}

/** The box of `span` on `geometry`: c·column + (c−1)·gap wide, r·row + (r−1)·gap high. */
export function spanBox(span: TileSpan, geometry: TileGeometry): { width: number; height: number } {
  return {
    width: span.cols * geometry.column + (span.cols - 1) * geometry.columnGap,
    height: span.rows * geometry.row + (span.rows - 1) * geometry.rowGap,
  };
}

/**
 * The span a box of `width` × `height` px snaps to on `geometry`: the nearest whole tracks (at
 * least 1), held within `limits` (core `clampTileSpan`, the nearest allowed span with a list).
 */
export function snapTileSpan(
  width: number,
  height: number,
  geometry: TileGeometry,
  limits: ResolvedTileLimits,
): TileSpan {
  const cols = Math.max(
    1,
    Math.round((width + geometry.columnGap) / (geometry.column + geometry.columnGap)),
  );
  const rows = Math.max(
    1,
    Math.round((height + geometry.rowGap) / (geometry.row + geometry.rowGap)),
  );
  return clampTileSpan({ cols, rows }, limits);
}

/**
 * The span Shift+`key` asks for from `span`: ←/→ one column less or more, ↑/↓ one row; within
 * `limits` (with an `allowed` list, the nearest allowed span that way, else `span`); undefined for
 * any other key.
 */
export function stepTileSpan(
  span: TileSpan,
  key: string,
  limits: ResolvedTileLimits,
): TileSpan | undefined {
  const steps: Readonly<Record<string, readonly [number, number]>> = {
    ArrowRight: [1, 0],
    ArrowLeft: [-1, 0],
    ArrowDown: [0, 1],
    ArrowUp: [0, -1],
  };
  const step = steps[key];
  if (!step) return undefined;
  const [dc, dr] = step;
  const asked = { cols: span.cols + dc, rows: span.rows + dr };
  const { min, max, allowed } = limits;
  if (!allowed) {
    return {
      cols: Math.min(max.cols, Math.max(min.cols, asked.cols)),
      rows: Math.min(max.rows, Math.max(min.rows, asked.rows)),
    };
  }
  const way = allowed.filter((a) =>
    dc !== 0 ? Math.sign(a.cols - span.cols) === dc : Math.sign(a.rows - span.rows) === dr,
  );
  if (way.length === 0) return span;
  const off = (a: TileSpan) => Math.abs(a.cols - asked.cols) + Math.abs(a.rows - asked.rows);
  return way.reduce((best, a) => (off(a) < off(best) ? a : best));
}

/** A span as the outline's label: "2×1". */
export function tileSpanLabel(span: TileSpan): string {
  return `${span.cols}×${span.rows}`;
}

/**
 * The handle's attributes: with `keys` a focusable `slider` named "Resize A", its value text
 * "2 by 1" and its column range, with the Shift+arrow shortcuts; without, pointer only (out of the
 * tab order and the accessibility tree).
 */
export function tileHandleAttrs(
  strings: ShellStrings,
  title: string,
  span: TileSpan,
  limits: ResolvedTileLimits,
  keys: boolean,
): Record<string, string> {
  if (!keys) return { tabindex: "-1", "aria-hidden": "true" };
  return {
    tabindex: "0",
    role: "slider",
    "aria-label": fill(strings.resizeTile, { title }),
    "aria-valuetext": fill(strings.tileSpanText, { cols: span.cols, rows: span.rows }),
    "aria-valuenow": String(span.cols),
    "aria-valuemin": String(limits.min.cols),
    "aria-valuemax": String(limits.max.cols),
    "aria-keyshortcuts": "Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown",
  };
}

/**
 * The tile grid `el` is in: the nearest `[data-tile-grid]` ancestor, across shadow roots (a Web
 * Components tile's frame sits in its host's shadow root, the host in the grid).
 */
export function tileGridElementOf(el: Element): HTMLElement | null {
  let node: Element | null = el;
  while (node) {
    const found = node.closest<HTMLElement>("[data-tile-grid]");
    if (found) return found;
    const root = node.getRootNode();
    node = root instanceof ShadowRoot ? root.host : null;
  }
  return null;
}

/**
 * The tracks `grid` draws: its first column track, its auto row and its gaps, from its computed
 * style (whatever unit the page set them in); the DS fallbacks where one does not parse.
 */
export function gridGeometryOf(grid: Element | null): TileGeometry {
  const fallback = {
    column: TILE_GEOMETRY.column,
    row: TILE_GEOMETRY.row,
    columnGap: TILE_GEOMETRY.gap,
    rowGap: TILE_GEOMETRY.gap,
  };
  if (!grid) return fallback;
  const style = getComputedStyle(grid);
  const px = (raw: string | undefined, or: number, positive = true) => {
    const value = parseFloat(raw ?? "");
    return Number.isFinite(value) && (positive ? value > 0 : value >= 0) ? value : or;
  };
  return {
    column: px(style.gridTemplateColumns.split(" ")[0], fallback.column),
    row: px(style.gridAutoRows.split(" ")[0], fallback.row),
    columnGap: px(style.columnGap, fallback.columnGap, false),
    rowGap: px(style.rowGap, fallback.rowGap, false),
  };
}

/** What a tile's handle resizes and how it reports. */
export interface TileResizeOptions {
  /** The tile's frame, the box a drag starts from. */
  readonly frame: () => HTMLElement | null;
  /** The span the tile draws at now. */
  readonly span: () => TileSpan;
  /** The limits it is resized within (`tileResizeLimits`). */
  readonly limits: () => ResolvedTileLimits;
  /** Whether Shift+arrows step it (`tiles.resize.keys`). */
  readonly keys: () => boolean;
  /** Saves a span (one `workspace.card.setTile`). */
  readonly commit: (span: TileSpan) => void;
  /** The handle's value text for a span ("2 by 1"), shown while a drag runs. */
  readonly valueText: (span: TileSpan) => string;
}

/** The dashed outline layer of a drag: a manual popover in the top layer, with its label. */
function outlineLayer(handle: HTMLElement): { layer: HTMLElement; label: HTMLElement } {
  const doc = handle.ownerDocument;
  const layer = doc.createElement("span");
  layer.className = tileResizeOutline;
  layer.setAttribute(TILE_RESIZE_OUTLINE_ATTR, "");
  layer.setAttribute("aria-hidden", "true");
  const label = doc.createElement("span");
  label.className = tileResizeLabel;
  layer.append(label);
  return { layer, label };
}

/**
 * Wires `handle` (inside the tile frame) for pointer and key resizing; returns the function that
 * removes the listeners (and a running drag's outline).
 */
export function attachTileResize(handle: HTMLElement, options: TileResizeOptions): () => void {
  let drag: {
    readonly x: number;
    readonly y: number;
    readonly rect: DOMRect;
    readonly geometry: TileGeometry;
    readonly limits: ResolvedTileLimits;
    readonly from: TileSpan;
    to: TileSpan;
    readonly layer: HTMLElement;
    readonly label: HTMLElement;
    readonly valueText: string | null;
  } | null = null;
  const draw = () => {
    if (!drag) return;
    const box = spanBox(drag.to, drag.geometry);
    drag.layer.style.width = `${box.width}px`;
    drag.layer.style.height = `${box.height}px`;
    drag.label.textContent = tileSpanLabel(drag.to);
    handle.setAttribute("aria-valuetext", options.valueText(drag.to));
  };
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !drag) return;
    e.preventDefault();
    e.stopPropagation();
    end(false);
  };
  const end = (commit: boolean) => {
    const d = drag;
    if (!d) return;
    drag = null;
    handle.ownerDocument.removeEventListener("keydown", onEscape, true);
    d.layer.remove();
    handle.removeAttribute("data-resizing");
    if (d.valueText !== null) handle.setAttribute("aria-valuetext", d.valueText);
    if (commit && !sameSpan(d.to, d.from)) options.commit(d.to);
  };
  const gridLimits = (grid: HTMLElement | null) =>
    limitsWithin(options.limits(), grid ? gridColumnsOf(grid) : undefined);
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const frame = options.frame();
    if (!frame) return;
    const grid = tileGridElementOf(frame);
    const from = options.span();
    const { layer, label } = outlineLayer(handle);
    const rect = frame.getBoundingClientRect();
    drag = {
      x: e.clientX,
      y: e.clientY,
      rect,
      geometry: gridGeometryOf(grid),
      limits: gridLimits(grid),
      from,
      to: from,
      layer,
      label,
      valueText: handle.getAttribute("aria-valuetext"),
    };
    handle.setPointerCapture(e.pointerId);
    handle.setAttribute("data-resizing", "true");
    layer.style.left = `${rect.left}px`;
    layer.style.top = `${rect.top}px`;
    draw();
    const topLayer = typeof layer.showPopover === "function";
    if (topLayer) layer.popover = "manual";
    handle.append(layer);
    if (topLayer) layer.showPopover();
    handle.ownerDocument.addEventListener("keydown", onEscape, true);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    e.stopPropagation();
    const to = snapTileSpan(
      drag.rect.width + e.clientX - drag.x,
      drag.rect.height + e.clientY - drag.y,
      drag.geometry,
      drag.limits,
    );
    if (sameSpan(to, drag.to)) return;
    drag.to = to;
    draw();
  };
  const onUp = () => end(true);
  const onCancel = () => end(false);
  const stop = (e: Event) => e.stopPropagation();
  const onDragStart = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onKey = (e: KeyboardEvent) => {
    if (drag || !e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !options.keys()) return;
    const from = options.span();
    const frame = options.frame();
    const to = stepTileSpan(from, e.key, gridLimits(frame && tileGridElementOf(frame)));
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    if (!sameSpan(to, from)) options.commit(to);
  };
  const listeners: [string, EventListener][] = [
    ["pointerdown", onDown as EventListener],
    ["pointermove", onMove as EventListener],
    ["pointerup", onUp],
    ["pointercancel", onCancel],
    ["lostpointercapture", onUp],
    ["click", stop],
    ["dblclick", stop],
    ["dragstart", onDragStart],
    ["keydown", onKey as EventListener],
  ];
  for (const [name, listener] of listeners) handle.addEventListener(name, listener);
  return () => {
    end(false);
    for (const [name, listener] of listeners) handle.removeEventListener(name, listener);
  };
}
