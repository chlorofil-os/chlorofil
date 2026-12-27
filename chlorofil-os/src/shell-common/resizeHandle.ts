/**
 * Resize handles (spec 05-shell §1.4 the dock, §2.3 the navigation panel; decisions 123, 206, 239):
 * one behaviour every shell attaches to a `separator` on a frame's edge. On a `left` or `right`
 * edge it resizes the frame's width, on the `top` edge (the bottom dock) its height; "width" below
 * is that size. A pointer drag previews through `draft` and saves once on release (a press without
 * a move saves nothing; a cancelled drag saves nothing); the arrows across the edge move it by
 * `RESIZE_STEP` (Shift: `RESIZE_BIG_STEP`), Home and End go to the smallest and largest, a double
 * click back to the first size. Every save is one `commit` with the size rounded and held to the
 * range.
 */

/** Arrow-key steps of a resize handle, in px; with Shift the larger one. */
export const RESIZE_STEP = 16;
export const RESIZE_BIG_STEP = 64;

/** A resizable width in px: first shown, narrowest, widest. */
export interface WidthRange {
  readonly initial: number;
  readonly min: number;
  readonly max: number;
}

/** The frame edge a handle sits on; the frame grows as that edge moves outward. */
export type ResizeEdge = "left" | "right" | "top";

/** The arrow keys that grow and shrink a frame from each edge. */
const EDGE_KEYS: Record<ResizeEdge, { readonly grow: string; readonly shrink: string }> = {
  left: { grow: "ArrowLeft", shrink: "ArrowRight" },
  right: { grow: "ArrowRight", shrink: "ArrowLeft" },
  top: { grow: "ArrowUp", shrink: "ArrowDown" },
};

/** What a handle resizes and how it reports. */
export interface ResizeHandleOptions {
  readonly range: WidthRange;
  /**
   * The frame edge the handle sits on: `left` (the side dock) widens as it moves left, `right`
   * (the navigation panel) as it moves right, `top` (the bottom dock) heightens as it moves up;
   * the arrow keys follow the edge.
   */
  readonly edge: ResizeEdge;
  /** The stored width, the base of the arrow keys. */
  readonly width: () => number;
  /** A drag's preview width, or null when the drag ends. */
  readonly draft: (width: number | null) => void;
  /** Saves a width. */
  readonly commit: (width: number) => void;
}

/** `width` rounded and held within `range`. */
export function clampToRange(range: WidthRange, width: number): number {
  return Math.min(range.max, Math.max(range.min, Math.round(width)));
}

/**
 * The width the arrow, Home or End key `key` asks for from `width`; undefined for any other key.
 * Shift takes the larger step.
 */
export function resizeKeyWidth(
  key: string,
  shift: boolean,
  width: number,
  range: WidthRange,
  edge: ResizeEdge,
): number | undefined {
  const step = shift ? RESIZE_BIG_STEP : RESIZE_STEP;
  const { grow, shrink } = EDGE_KEYS[edge];
  if (key === grow) return clampToRange(range, width + step);
  if (key === shrink) return clampToRange(range, width - step);
  if (key === "Home") return range.min;
  if (key === "End") return range.max;
  return undefined;
}

/**
 * Wires `handle` (a child of the frame it resizes, or slotted into one) for pointer, key and
 * double-click resizing; returns the function that removes the listeners. A drag starts from the frame's shown size.
 */
export function attachResizeHandle(handle: HTMLElement, options: ResizeHandleOptions): () => void {
  const { range, edge } = options;
  const vertical = edge === "top";
  let drag: { at: number; from: number; to?: number } | null = null;
  const end = (commit: boolean) => {
    const d = drag;
    if (!d) return;
    drag = null;
    options.draft(null);
    if (commit && d.to !== undefined) options.commit(d.to);
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const frame = (handle.assignedSlot ?? handle).parentElement?.getBoundingClientRect();
    const from = (vertical ? frame?.height : frame?.width) ?? options.width();
    drag = { at: vertical ? e.clientY : e.clientX, from };
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const moved = (vertical ? e.clientY : e.clientX) - drag.at;
    drag.to = clampToRange(range, drag.from + (edge === "right" ? moved : -moved));
    options.draft(drag.to);
  };
  const onUp = () => end(true);
  const onCancel = () => end(false);
  const onDouble = () => options.commit(range.initial);
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to = resizeKeyWidth(e.key, e.shiftKey, options.width(), range, edge);
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    options.commit(to);
  };
  handle.addEventListener("pointerdown", onDown);
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  handle.addEventListener("pointercancel", onCancel);
  handle.addEventListener("lostpointercapture", onUp);
  handle.addEventListener("dblclick", onDouble);
  handle.addEventListener("keydown", onKey);
  return () => {
    handle.removeEventListener("pointerdown", onDown);
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onUp);
    handle.removeEventListener("pointercancel", onCancel);
    handle.removeEventListener("lostpointercapture", onUp);
    handle.removeEventListener("dblclick", onDouble);
    handle.removeEventListener("keydown", onKey);
  };
}
