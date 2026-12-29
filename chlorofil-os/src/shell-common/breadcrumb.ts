/** Breadcrumb folding every shell applies the same way (spec 05-shell §2.2). */
import { type CardNode, selectPath } from "@/core";
import { remPx } from "@/lib/dom";

/** The deepest card of a shell's forward trail; `null` before the first focus. */
export interface CrumbTrail {
  end: string | null;
}

/**
 * The forward trail: the cards after `focusId` on the path to the deepest card visited while the
 * focus stayed on that path. A focus off the path (or a trail end no longer in `tree`) starts a new
 * trail at `focusId`.
 */
export function forwardTrail(
  trail: CrumbTrail,
  tree: CardNode,
  focusId: string,
): readonly CardNode[] {
  const path = trail.end ? selectPath(tree, trail.end) : [];
  const at = path.findIndex((node) => node.id === focusId);
  if (at < 0) {
    trail.end = focusId;
    return [];
  }
  return path.slice(at + 1);
}

/** Above this many items: root, "…", the last 2 ancestors and the current card. */
const BREADCRUMB_MAX_ITEMS = 5;

/** An ancestor crumb, or the `…` holding the hidden ancestors; `at` = first path index shown. */
export type CrumbItem<T> =
  | { readonly kind: "crumb"; readonly at: number; readonly crumb: T }
  | { readonly kind: "more"; readonly at: number; readonly hidden: T[] };

/** How many ancestors of a path of `length` (root..current) show before any width folding. */
export function crumbBase(length: number): number {
  return length > BREADCRUMB_MAX_ITEMS ? 3 : Math.max(0, length - 1);
}

/**
 * Indices of the `count` ancestors kept visible, by priority: parent, root, then the remaining
 * ancestors from the nearest outwards.
 */
function keptAncestors(n: number, count: number): Set<number> {
  const order = n > 0 ? [n - 1, ...(n > 1 ? [0] : [])] : [];
  for (let i = n - 2; i > 0; i--) order.push(i);
  return new Set(order.slice(0, count));
}

/** The ancestor items of `path` (root..current, current excluded) with `keep` ancestors shown. */
export function crumbItems<T>(path: readonly T[], keep: number): CrumbItem<T>[] {
  const ancestors = path.slice(0, -1);
  const kept = keptAncestors(ancestors.length, keep);
  const items: CrumbItem<T>[] = [];
  ancestors.forEach((crumb, i) => {
    const last = items.at(-1);
    if (kept.has(i)) items.push({ kind: "crumb", at: i, crumb });
    else if (last?.kind === "more") last.hidden.push(crumb);
    else items.push({ kind: "more", at: i, hidden: [crumb] });
  });
  return items;
}

/** A crumb never renders narrower than this (or its text, if shorter); more fold instead. */
const CRUMB_MIN_REM = 3;

/** More than 12 entries scroll inside a crumb menu; 2rem rows plus padding. */
export const CRUMB_MENU_HEIGHT = "max-h-[min(60vh,24.5rem)]";

/**
 * One width-fit pass over a rendered crumb list `ol`: each crumb's item gets a minimum width of the
 * smaller of its text and `CRUMB_MIN_REM`, plus what precedes it in the item (its separator). True
 * when the row still overflows, so the shell folds one more ancestor into the "…" and fits again.
 */
export function crumbsOverflow(ol: HTMLElement): boolean {
  const rem = remPx();
  for (const el of ol.querySelectorAll<HTMLElement>('[data-crumb], [aria-current="page"]')) {
    const li = el.parentElement;
    if (!li) continue;
    const lead = el.getBoundingClientRect().left - li.getBoundingClientRect().left;
    const min = `${Math.ceil(lead + Math.min(el.scrollWidth, CRUMB_MIN_REM * rem))}px`;
    if (li.style.minWidth !== min) li.style.minWidth = min;
  }
  return ol.scrollWidth > ol.clientWidth + 1;
}

/**
 * Calls `refit` when the width of the space around the breadcrumb `nav` changes (its parent and its
 * enclosing header, through a slot in Web Components). Returns the stop.
 */
export function watchCrumbSpace(nav: HTMLElement, refit: () => void): () => void {
  const parent = nav.parentElement;
  const header = nav.closest("header") ?? parent?.assignedSlot?.closest("header");
  const targets = [parent, header].filter((el): el is HTMLElement => !!el);
  const widths = new Map(targets.map((el) => [el, el.clientWidth]));
  const observer = new ResizeObserver(() => {
    let changed = false;
    for (const el of targets) {
      if (widths.get(el) !== el.clientWidth) changed = true;
      widths.set(el, el.clientWidth);
    }
    if (changed) refit();
  });
  for (const el of targets) observer.observe(el);
  return () => observer.disconnect();
}
