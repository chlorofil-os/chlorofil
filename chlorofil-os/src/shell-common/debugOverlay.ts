/**
 * The debug modes' drawing (decision 216), shared by all shells: while the device's
 * `ui.debugModes` holds `grid` (the debug card's switch, `ui.debug.set`), an overlay over every
 * tile grid of the shell (`[data-tile-grid]` under its root, through open shadow roots, so the
 * stage, dock and nested grids): the grid's content box, its column tracks labelled with their
 * widths, the column and row gaps, the row tracks, the width no track fills (on both sides of a
 * centred grid) and a summary line under each grid. Everything is read from the grids' computed
 * styles, so it shows whatever page CSS, the mount option `tiles` or a container's grid options
 * set. A fixed, pointer-transparent layer where the shell's styles apply (the element's shadow
 * root; for the React shell `document.body`, as React clears its container on its first commit),
 * checked every frame and rebuilt only when a grid's geometry changed; the grids are looked up
 * again at most every `RESCAN_MS`. While it holds `spacing`, a second layer shades the box model of
 * the stage body, every element from a tile grid up to the stage, every tile and each tile's direct
 * parts: margin (warning), border (primary), padding (success) and the content box (info outline),
 * labelled with the non-zero padding and margin in px (top/right/bottom/left). Browser module.
 */
import { DEBUG_MODES, type DebugMode, type WorkspaceStore } from "@/core";

/** How often the overlay looks for grids again, in ms. */
const RESCAN_MS = 500;

/** The overlay's pieces. */
const CLASSES = {
  layer: "pointer-events-none fixed inset-0 z-[2147483647]",
  box: "absolute outline-dashed outline-2 outline-primary",
  track: "absolute border-x border-chlorofil-info bg-chlorofil-info/10",
  columnGap: "absolute bg-chlorofil-warning/25",
  rowGap: "absolute bg-chlorofil-warning/10",
  rowLine: "absolute border-t border-dashed border-chlorofil-info/60",
  empty: "absolute bg-destructive/25 outline outline-1 outline-destructive",
  trackLabel:
    "absolute whitespace-nowrap font-mono text-[11px] font-semibold leading-4 text-chlorofil-info",
  emptyLabel:
    "absolute whitespace-nowrap font-mono text-[11px] font-semibold leading-4 text-destructive",
  summary:
    "absolute whitespace-nowrap rounded bg-background/80 px-1 font-mono text-[11px] font-semibold leading-4 text-primary",
} as const;

/** The spacing overlay's pieces. */
const SPACING = {
  margin: "absolute bg-chlorofil-warning/20",
  border: "absolute bg-primary/30",
  padding: "absolute bg-chlorofil-success/20",
  content: "absolute outline-dashed outline-1 outline-chlorofil-info/70",
  label:
    "absolute whitespace-nowrap rounded bg-background/80 px-0.5 font-mono text-[10px] font-semibold leading-3 text-chlorofil-success",
  marginLabel:
    "absolute whitespace-nowrap rounded bg-background/80 px-0.5 font-mono text-[10px] font-semibold leading-3 text-chlorofil-warning",
} as const;

/** A viewport rectangle a drawing is clipped to. */
interface ClipRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** One grid's measured geometry, in viewport px. */
interface GridGeometry {
  readonly clip: ClipRect;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly columns: readonly number[];
  readonly rows: readonly number[];
  readonly columnGap: number;
  readonly rowGap: number;
  readonly offset: number;
}

/** The px lengths of a computed track list (`"287px 287px"`). */
const lengths = (list: string): number[] =>
  list
    .split(/\s+/)
    .map(parseFloat)
    .filter((n) => Number.isFinite(n));

/**
 * The part of the viewport where `el` is visible: the viewport cut by the padding box of every
 * ancestor that clips its overflow (the stage body, the dock body), across shadow roots.
 */
function clipOf(el: Element): ClipRect {
  let clip = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (let a = parentOf(el); a; a = parentOf(a)) {
    const style = getComputedStyle(a);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const r = a.getBoundingClientRect();
    const left = r.left + px(style.borderLeftWidth);
    const top = r.top + px(style.borderTopWidth);
    clip = {
      left: Math.max(clip.left, left),
      top: Math.max(clip.top, top),
      right: Math.min(clip.right, left + a.clientWidth),
      bottom: Math.min(clip.bottom, top + a.clientHeight),
    };
  }
  return clip;
}

/**
 * `pieces` (positioned in viewport px) inside a box that clips them to `clip`, shifted into its
 * coordinates; nothing when `clip` is empty.
 */
function clipped(pieces: readonly HTMLDivElement[], clip: ClipRect): HTMLDivElement[] {
  if (clip.right <= clip.left || clip.bottom <= clip.top) return [];
  const box = piece(
    "absolute overflow-hidden",
    clip.left,
    clip.top,
    clip.right - clip.left,
    clip.bottom - clip.top,
  );
  for (const el of pieces) {
    el.style.left = `${String(parseFloat(el.style.left) - clip.left)}px`;
    el.style.top = `${String(parseFloat(el.style.top) - clip.top)}px`;
  }
  box.append(...pieces);
  return [box];
}

/** The element above `el`, across a shadow root to its host. */
function parentOf(el: Element): Element | null {
  const root = el.getRootNode();
  return el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
}

/** A computed length in px; 0 for `normal` and the like. */
const px = (value: string): number => parseFloat(value) || 0;

/** Rounded to 0.1px for the labels. */
const round = (n: number): number => Math.round(n * 10) / 10;

/** Every `[data-tile-grid]` under `root`, through open shadow roots. */
function findGrids(root: ParentNode, found: HTMLElement[] = []): HTMLElement[] {
  found.push(...root.querySelectorAll<HTMLElement>("[data-tile-grid]"));
  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) findGrids(el.shadowRoot, found);
  }
  return found;
}

/**
 * Where the tracks start within the content box: the grid's `justify-content` over the width the
 * tracks and gaps leave.
 */
function trackOffset(justify: string, free: number): number {
  if (free <= 0) return 0;
  if (justify.includes("center")) return free / 2;
  if (/\b(end|flex-end|right)\b/.test(justify)) return free;
  return 0;
}

/** `grid`'s geometry, or undefined while it is not rendered. */
function measure(grid: HTMLElement): GridGeometry | undefined {
  const rect = grid.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return undefined;
  const style = getComputedStyle(grid);
  const columns = lengths(style.gridTemplateColumns);
  const columnGap = px(style.columnGap);
  const width = grid.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
  const used = columns.reduce((sum, w) => sum + w, 0) + columnGap * Math.max(0, columns.length - 1);
  return {
    clip: clipOf(grid),
    left: rect.left + px(style.borderLeftWidth) + px(style.paddingLeft),
    top: rect.top + px(style.borderTopWidth) + px(style.paddingTop),
    width,
    height: grid.clientHeight - px(style.paddingTop) - px(style.paddingBottom),
    columns,
    rows: lengths(style.gridTemplateRows),
    columnGap,
    rowGap: px(style.rowGap),
    offset: trackOffset(style.justifyContent, width - used),
  };
}

/** A positioned overlay piece. */
function piece(
  className: string,
  left: number,
  top: number,
  width: number,
  height: number,
  text?: string,
): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  el.style.left = `${String(left)}px`;
  el.style.top = `${String(top)}px`;
  el.style.width = `${String(Math.max(0, width))}px`;
  el.style.height = `${String(Math.max(0, height))}px`;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** The overlay pieces of one grid. */
function drawGrid(g: GridGeometry): HTMLDivElement[] {
  const out = [piece(CLASSES.box, g.left, g.top, g.width, g.height)];
  let x = g.left + g.offset;
  g.columns.forEach((w, i) => {
    out.push(piece(CLASSES.track, x, g.top, w, g.height));
    out.push(
      piece(
        CLASSES.trackLabel,
        x + 4,
        g.top - 16,
        w,
        16,
        `col ${String(i + 1)} · ${String(round(w))}px`,
      ),
    );
    if (i < g.columns.length - 1)
      out.push(piece(CLASSES.columnGap, x + w, g.top, g.columnGap, g.height));
    x += w + g.columnGap;
  });
  const used = x - g.columnGap - (g.left + g.offset);
  let y = g.top;
  g.rows.forEach((h, i) => {
    if (i > 0) out.push(piece(CLASSES.rowGap, g.left, y - g.rowGap, g.width, g.rowGap));
    out.push(piece(CLASSES.rowLine, g.left, y, g.width, 0));
    y += h + g.rowGap;
  });
  const before = g.offset;
  const after = g.width - g.offset - Math.max(0, used);
  for (const [start, size] of [
    [g.left, before],
    [g.left + g.offset + Math.max(0, used), after],
  ] as const) {
    if (size < 0.5) continue;
    out.push(piece(CLASSES.empty, start, g.top, size, g.height));
    out.push(piece(CLASSES.emptyLabel, start + 4, g.top + 4, size, 16, `${String(round(size))}px`));
  }
  const widths = [...new Set(g.columns.map(round))].join("/");
  out.push(
    piece(
      CLASSES.summary,
      g.left,
      g.top + g.height + 4,
      0,
      16,
      `grid ${String(round(g.width))}px · ${String(g.columns.length)} cols × ${widths}px · gap ${String(round(g.columnGap))}px · used ${String(round(Math.max(0, used)))}px · empty ${String(round(before + after))}px`,
    ),
  );
  return out;
}

/** The four sides of a computed box property (`padding`, `margin`, `border-*-width`), in px. */
interface Sides {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** One element's measured box model, in viewport px (its border box and the three side sets). */
interface BoxGeometry {
  readonly clip: ClipRect;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly margin: Sides;
  readonly border: Sides;
  readonly padding: Sides;
}

/** The four sides `read` gives (by side name), in px. */
function sides(read: (side: string) => string): Sides {
  return {
    top: px(read("top")),
    right: px(read("right")),
    bottom: px(read("bottom")),
    left: px(read("left")),
  };
}

/** `el`'s box model, or undefined while it is not rendered. */
function measureBox(el: Element): BoxGeometry | undefined {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return undefined;
  const style = getComputedStyle(el);
  const get = (name: string) => (side: string) =>
    style.getPropertyValue(`${name}-${side}${name === "border" ? "-width" : ""}`);
  return {
    clip: clipOf(el),
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    margin: sides(get("margin")),
    border: sides(get("border")),
    padding: sides(get("padding")),
  };
}

/** Every element under `root` matching `selector`, through open shadow roots. */
function findAll(root: ParentNode, selector: string, found: Element[] = []): Element[] {
  found.push(...root.querySelectorAll(selector));
  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) findAll(el.shadowRoot, selector, found);
  }
  return found;
}

/**
 * The elements the spacing overlay shades: each tile grid and its ancestors up to the stage (the
 * `main` card), and each tile frame with its direct children.
 */
function spacingTargets(root: ParentNode): Element[] {
  const out = new Set<Element>();
  for (const grid of findGrids(root)) {
    for (let el: Element | null = grid; el; el = parentOf(el)) {
      out.add(el);
      if (el.matches("main[data-chlorofil-card]")) break;
    }
  }
  for (const tile of findAll(root, "[data-chlorofil-card][data-tile-span]")) {
    out.add(tile);
    for (const part of tile.children) out.add(part);
  }
  return [...out];
}

/** The `t/r/b/l` label of `s`, or undefined when every side is 0. */
function sidesText(prefix: string, s: Sides): string | undefined {
  if (s.top === 0 && s.right === 0 && s.bottom === 0 && s.left === 0) return undefined;
  const all = [s.top, s.right, s.bottom, s.left].map(round);
  return `${prefix} ${new Set(all).size === 1 ? String(all[0]) : all.join("/")}`;
}

/** The ring of `outer` minus `inner` sides around the box at `l`, `t`, `w`, `h`, as four strips. */
function ring(className: string, l: number, t: number, w: number, h: number, s: Sides) {
  return [
    piece(className, l, t, w, s.top),
    piece(className, l, t + h - s.bottom, w, s.bottom),
    piece(className, l, t + s.top, s.left, h - s.top - s.bottom),
    piece(className, l + w - s.right, t + s.top, s.right, h - s.top - s.bottom),
  ].filter((el) => el.style.width !== "0px" && el.style.height !== "0px");
}

/** The overlay pieces of one element's box model. */
function drawBox(b: BoxGeometry): HTMLDivElement[] {
  const m = b.margin;
  const out = ring(
    SPACING.margin,
    b.left - m.left,
    b.top - m.top,
    b.width + m.left + m.right,
    b.height + m.top + m.bottom,
    m,
  );
  out.push(...ring(SPACING.border, b.left, b.top, b.width, b.height, b.border));
  const pl = b.left + b.border.left;
  const pt = b.top + b.border.top;
  const pw = b.width - b.border.left - b.border.right;
  const ph = b.height - b.border.top - b.border.bottom;
  out.push(...ring(SPACING.padding, pl, pt, pw, ph, b.padding));
  const p = b.padding;
  out.push(
    piece(SPACING.content, pl + p.left, pt + p.top, pw - p.left - p.right, ph - p.top - p.bottom),
  );
  const padding = sidesText("p", p);
  if (padding) out.push(piece(SPACING.label, pl + 2, pt + 2, 0, 12, padding));
  const margin = sidesText("m", m);
  if (margin)
    out.push(piece(SPACING.marginLabel, b.left - m.left + 2, b.top - m.top + 2, 0, 12, margin));
  return out;
}

/**
 * Starts the spacing overlay over the stage, grids and tiles under `root`, its layer appended to
 * `parent`; returns the function that removes it.
 */
export function startSpacingOverlay(root: ParentNode, parent: ParentNode): () => void {
  const layer = document.createElement("div");
  layer.className = CLASSES.layer;
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-debug-spacing", "");
  parent.append(layer);
  let targets: Element[] = [];
  let scanned = 0;
  let drawn = "";
  let frame = 0;
  const tick = (now: number) => {
    if (now - scanned >= RESCAN_MS) {
      targets = spacingTargets(root);
      scanned = now;
    }
    const boxes = targets.flatMap((el) => measureBox(el) ?? []);
    const key = JSON.stringify(boxes);
    if (key !== drawn) {
      drawn = key;
      layer.replaceChildren(...boxes.flatMap((b) => clipped(drawBox(b), b.clip)));
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    layer.remove();
  };
}

/**
 * Starts the grid overlay over the grids under `root`, its layer appended to `parent`; returns the
 * function that removes it.
 */
export function startGridOverlay(root: ParentNode, parent: ParentNode): () => void {
  const layer = document.createElement("div");
  layer.className = CLASSES.layer;
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-debug-grid", "");
  parent.append(layer);
  let grids: HTMLElement[] = [];
  let scanned = 0;
  let drawn = "";
  let frame = 0;
  const tick = (now: number) => {
    if (now - scanned >= RESCAN_MS) {
      grids = findGrids(root);
      scanned = now;
    }
    const shapes = grids.flatMap((grid) => measure(grid) ?? []);
    const key = JSON.stringify(shapes);
    if (key !== drawn) {
      drawn = key;
      layer.replaceChildren(...shapes.flatMap((g) => clipped(drawGrid(g), g.clip)));
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    layer.remove();
  };
}

/**
 * Runs the debug modes `store`'s device turns on (`ui.debugModes`) for the shell under `root`,
 * drawing into `parent`, starting and stopping them as the switches change; returns the function
 * that stops following and removes what is drawn.
 */
export function followDebugModes(
  store: WorkspaceStore,
  root: ParentNode,
  parent: ParentNode,
): () => void {
  const starts: Readonly<Record<DebugMode, (root: ParentNode, parent: ParentNode) => () => void>> =
    { grid: startGridOverlay, spacing: startSpacingOverlay };
  const stops = new Map<DebugMode, () => void>();
  const sync = () => {
    const modes = store.getState().ui.debugModes ?? [];
    for (const mode of DEBUG_MODES) {
      const on = modes.includes(mode);
      const stop = stops.get(mode);
      if (on && !stop) stops.set(mode, starts[mode](root, parent));
      if (!on && stop) {
        stop();
        stops.delete(mode);
      }
    }
  };
  sync();
  const off = store.subscribe(sync);
  return () => {
    off();
    for (const stop of stops.values()) stop();
    stops.clear();
  };
}
