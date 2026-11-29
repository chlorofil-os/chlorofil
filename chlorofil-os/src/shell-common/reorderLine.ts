/**
 * The reorder line of card drag and drop (spec 03-views §4, decision 210, DS §3.11): where it goes
 * for a drop beside a tile, measured from the DOM once for every shell, and the one overlay element
 * each shell paints it on. The overlay is a manual popover in the top layer, so no tile's clipping
 * (`overflow-hidden`, `content-visibility`) or containing block cuts it, and `pointer-events-none`,
 * so the drag's hit testing goes through it.
 */
import type { CardId } from "@/core";
import { type Box, type DropAxis, type LineBox, reorderLineBox, type ReorderSide } from "./drop";

/** The reorder line a drag shows right now: beside which card, on which side, and its box. */
export interface ReorderLine extends LineBox {
  readonly id: CardId;
  readonly side: ReorderSide;
}

/** The overlay's marker attribute (e2e finds it by it). */
export const REORDER_LINE_ATTR = "data-reorder-line";

/** The overlay's classes: a 2px `primary` bar with rounded caps, fixed, never hit-tested. */
export const reorderLineClass =
  "pointer-events-none fixed inset-auto z-50 m-0 overflow-visible rounded-full border-0 bg-primary p-0";

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function sized(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function sameBox(a: Box, b: Box): boolean {
  return (
    Math.abs(a.left - b.left) <= 2 &&
    Math.abs(a.top - b.top) <= 2 &&
    Math.abs(a.width - b.width) <= 2 &&
    Math.abs(a.height - b.height) <= 2
  );
}

/** The nearest sized element sibling of `el` on one side. */
function sibling(el: Element, prev: boolean): Element | undefined {
  let at = prev ? el.previousElementSibling : el.nextElementSibling;
  while (at && !sized(at)) at = prev ? at.previousElementSibling : at.nextElementSibling;
  return at ?? undefined;
}

/** `el`'s parent element, or its shadow root's host. */
function up(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/**
 * The layout item `el` is: itself, or the outermost ancestor with the same box (a custom element
 * hosting the tile in its shadow root) or no box (`display: contents`), up to the first with
 * siblings.
 */
function itemOf(el: Element): Element {
  const box = boxOf(el);
  let item = el;
  while (!sibling(item, true) && !sibling(item, false)) {
    const parent = up(item);
    if (!parent || !(sameBox(boxOf(parent), box) || !sized(parent))) break;
    item = parent;
  }
  return item;
}

function px(value: string): number {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * The reorder line of a drop on `side` of tile, icon cell or row `el` (spec 03-views §4, decision
 * 210), its zones split along `axis`: centred in the gap to the neighbouring item
 * (`reorderLineBox`).
 */
export function measureLine(
  el: Element,
  id: CardId,
  side: ReorderSide,
  axis: DropAxis,
): ReorderLine {
  const item = itemOf(el);
  const prev = sibling(item, true);
  const next = sibling(item, false);
  const parent = up(item);
  const style = parent ? getComputedStyle(parent) : null;
  const gap = { x: px(style?.columnGap ?? ""), y: px(style?.rowGap ?? "") };
  const near = { prev: prev && boxOf(prev), next: next && boxOf(next) };
  return { id, side, ...reorderLineBox(boxOf(el), side, near, gap, axis) };
}

/** Whether two reorder lines are the same (`null` = none). */
export function sameLine(a: ReorderLine | null, b: ReorderLine | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.id === b.id &&
    a.side === b.side &&
    a.orientation === b.orientation &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height)
  );
}

/**
 * Paints `line` on the overlay `el` (a `popover="manual"` element with `reorderLineClass` and
 * `data-reorder-line`): placed and shown, or hidden with `null`. Its card, side and orientation go
 * on `data-card`, `data-side` and `data-orientation` while it shows.
 */
export function paintLine(el: HTMLElement, line: ReorderLine | null): void {
  const open = el.matches(":popover-open");
  if (!line) {
    for (const name of ["data-card", "data-side", "data-orientation"]) el.removeAttribute(name);
    if (open) el.hidePopover();
    return;
  }
  el.style.left = `${line.left}px`;
  el.style.top = `${line.top}px`;
  el.style.width = `${line.width}px`;
  el.style.height = `${line.height}px`;
  el.setAttribute("data-card", line.id);
  el.setAttribute("data-side", line.side);
  el.setAttribute("data-orientation", line.orientation);
  if (!open && el.isConnected) el.showPopover();
}
