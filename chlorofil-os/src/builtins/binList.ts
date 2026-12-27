/**
 * The item list of a bin card's full view (DS §3.11, spec 05-shell §4.6, §4.7), windowed: the
 * trash's list and an archive owner's archive section (builtins/trash.ts). Framework-free DOM
 * (decision 220); each row's type icon is drawn by the shell (`ctx.mountIcon`).
 */
import {
  type BinItem,
  type CardId,
  getCardType,
  type IconRef,
  type Disposable,
  TIP_ATTR,
} from "@/core";
import { cn } from "@/lib/cn";
import { focusRing, rowListActions, rowListItem, rowListText } from "@/shell-common/classes";
import { binDetails } from "@/shell-common/binFacts";
import { textButton } from "@/shell-common/dialog";
import { h, reconcile, setAttrs } from "@/shell-common/dom";
import { refusalText, type ShellStrings } from "@/shell-common/strings";

/** The assumed height of a row not yet measured, before any row is (DS §3.11 row height). */
const ROW_ESTIMATE = 56;

/** Pixels of rows rendered beyond each edge of the visible part of the list. */
const OVERSCAN = 400;

/** The rendered window's edges snap to multiples of this many rows, so a scroll redraws rarely. */
const WINDOW_STEP = 8;

/** Redraw passes of one layout before it stops (heights settle in two or three). */
const MAX_PASSES = 12;

/** The icon of an item whose type is not registered (lucide `file-question`). */
const UNKNOWN_ICON: IconRef = {
  svg: '<path d="M12 17h.01"/><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M9.1 9a3 3 0 0 1 5.82 1c0 2-3 3-3 3"/>',
};

interface Range {
  readonly start: number;
  readonly end: number;
}

/** The nearest ancestor of `el` that scrolls vertically; null when the document does. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

/** The visible band of `scroller` (the window when null), top and bottom in client pixels. */
function viewport(scroller: HTMLElement | null): [number, number] {
  if (!scroller) return [0, window.innerHeight];
  const top = scroller.getBoundingClientRect().top + scroller.clientTop;
  return [top, top + scroller.clientHeight];
}

/** Whether any of `el` shows in the visible band of `scroller`. */
function inView(el: Element, scroller: HTMLElement | null): boolean {
  const [top, bottom] = viewport(scroller);
  const rect = el.getBoundingClientRect();
  return rect.bottom > top && rect.top < bottom;
}

/** The first row ending below `y`, given the `n + 1` row offsets; `n` when none does. */
export function rowAt(offsets: readonly number[], y: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((offsets[mid + 1] ?? Infinity) > y) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Rows `start`..`end` widened to `WINDOW_STEP` multiples and clamped to `n`. */
export function snapped(start: number, end: number, n: number): Range {
  return {
    start: Math.min(n, Math.floor(start / WINDOW_STEP) * WINDOW_STEP),
    end: Math.min(n, Math.ceil(end / WINDOW_STEP) * WINDOW_STEP),
  };
}

/** What a bin list shows and does; a new one is passed to `update`. */
export interface BinListProps {
  readonly items: readonly BinItem[];
  readonly strings: ShellStrings;
  readonly highlight: CardId | undefined;
  /** An archive's list (its entry date reads "Archived"). */
  readonly archive: boolean;
  /** `ctx.mountIcon` of the view. */
  readonly mountIcon: (el: HTMLElement, icon: IconRef, px?: number) => Disposable;
  readonly onRestore: (item: BinItem) => void;
  readonly onDelete: (item: BinItem) => void;
}

/** A mounted bin list: its element, put in the document by the caller. */
export interface BinList {
  readonly element: HTMLUListElement;
  readonly update: (props: BinListProps) => void;
  readonly unmount: () => void;
}

/** One rendered row and what it shows. */
interface Row {
  readonly li: HTMLLIElement;
  item: BinItem;
  readonly sync: (item: BinItem, position: number, size: number, highlighted: boolean) => void;
  readonly dispose: () => void;
}

/**
 * The list, windowed: only the rows near the visible part of the nearest scrolling ancestor are
 * rendered, with `aria-hidden` spacers of their measured (else estimated) height for the rest, so
 * the scroll height stays that of the full list. Heights are measured per item after each draw,
 * dropped when the list's width changes (rows wrap under 480px) and pruned when an item leaves the
 * list. The first and last rows, the highlighted one and the one holding focus are always
 * rendered: Tab from the header lands on row 1, Shift+Tab from below the list on the last row, and
 * a scroll never removes focus. Tab from row to row stays in order because focusing a row's button
 * scrolls it into view and the window, which extends `OVERSCAN` past the visible band, follows on
 * that scroll before the next key. The highlighted row takes focus once the heights settle, and a
 * focused row in view when heights change is scrolled back into view after (spacers opt out of
 * scroll anchoring; Safari has none). Each row carries `aria-posinset` / `aria-setsize`, so the
 * list size is the full count. Rows are kept per item and updated in place.
 */
export function binList(first: BinListProps, place: (element: HTMLElement) => void): BinList {
  let props = first;
  const element = h("ul", { role: "list", class: "rounded-md border border-border bg-card" });
  const made = new Map<string, HTMLLIElement>();
  const rows = new Map<CardId, Row>();
  let heights = new Map<CardId, number>();
  let offsets: number[] = [0];
  let index = new Map<CardId, number>();
  let range = snapped(
    0,
    Math.ceil((window.innerHeight + OVERSCAN) / ROW_ESTIMATE),
    props.items.length,
  );
  let focused: CardId | undefined;
  let pendingFocus: CardId | undefined = props.highlight;
  let settle: CardId | undefined;
  let scroller: HTMLElement | null = null;
  let busy = false;
  let again = false;
  const askedAgain = () => again;
  let started = false;
  let frame = 0;
  let stop: (() => void) | undefined;

  const measureOffsets = () => {
    const known = [...heights.values()];
    const estimate = known.length
      ? known.reduce((sum, value) => sum + value, 0) / known.length
      : ROW_ESTIMATE;
    const at = [0];
    const byId = new Map<CardId, number>();
    let total = 0;
    props.items.forEach((item, i) => {
      byId.set(item.id, i);
      total += heights.get(item.id) ?? estimate;
      at.push(total);
    });
    offsets = at;
    index = byId;
  };

  const rowFor = (item: BinItem): Row => {
    const existing = rows.get(item.id);
    if (existing) return existing;
    const row = binRow(item, () => props);
    rows.set(item.id, row);
    return row;
  };

  const draw = () => {
    measureOffsets();
    const { items, highlight } = props;
    const n = items.length;
    const shown = new Set<number>();
    for (let i = range.start; i < Math.min(range.end, n); i++) shown.add(i);
    for (const id of [highlight, focused]) {
      const i = id === undefined ? undefined : index.get(id);
      if (i !== undefined) shown.add(i);
    }
    if (n > 0) shown.add(0).add(n - 1);
    const order = [...shown].sort((a, b) => a - b);
    const keys: string[] = [];
    const rowEls = new Map<string, HTMLLIElement>();
    const gaps = new Map<string, number>();
    let next = 0;
    for (const i of order) {
      const item = items[i];
      if (!item) continue;
      if (i > next) {
        const key = `gap-${i}`;
        keys.push(key);
        gaps.set(key, (offsets[i] ?? 0) - (offsets[next] ?? 0));
      }
      const row = rowFor(item);
      row.sync(item, i + 1, n, item.id === highlight);
      keys.push(`row:${item.id}`);
      rowEls.set(`row:${item.id}`, row.li);
      next = i + 1;
    }
    reconcile(
      element,
      keys,
      made,
      (key) =>
        rowEls.get(key) ?? h("li", { "aria-hidden": "true", class: "[overflow-anchor:none]" }),
      (removed) => {
        const id = removed.getAttribute("data-trash-item");
        if (id === null) return;
        rows.get(id)?.dispose();
        rows.delete(id);
      },
    );
    for (const [key, height] of gaps) {
      const spacer = made.get(key);
      if (spacer) spacer.style.height = `${height}px`;
    }
  };

  const measure = (): Map<CardId, number> | undefined => {
    let changed: Map<CardId, number> | undefined;
    for (const id of heights.keys()) {
      if (!index.has(id)) (changed ??= new Map(heights)).delete(id);
    }
    for (const [id, row] of rows) {
      if (!row.li.isConnected) continue;
      const height = row.li.offsetHeight;
      if (heights.get(id) !== height) (changed ??= new Map(heights)).set(id, height);
    }
    return changed;
  };

  const nextRange = (): Range => {
    const top = element.getBoundingClientRect().top + element.clientTop;
    const [viewTop, viewBottom] = viewport(scroller);
    const count = offsets.length - 1;
    return snapped(
      rowAt(offsets, viewTop - top - OVERSCAN),
      rowAt(offsets, viewBottom - top + OVERSCAN) + 1,
      count,
    );
  };

  const layout = () => {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      for (let pass = 0; pass < MAX_PASSES; pass++) {
        again = false;
        draw();
        if (!started) return;
        const changed = measure();
        if (changed) {
          const { activeElement } = element.getRootNode() as Document | ShadowRoot;
          const row = activeElement?.closest("[data-trash-item]");
          if (row && element.contains(row) && inView(row, scroller)) {
            settle ??= row.getAttribute("data-trash-item") ?? undefined;
          }
          heights = changed;
          continue;
        }
        const focus = pendingFocus;
        const keep = settle;
        pendingFocus = settle = undefined;
        if (focus !== undefined) rows.get(focus)?.li.focus();
        else if (keep !== undefined) rows.get(keep)?.li.scrollIntoView({ block: "nearest" });
        measureOffsets();
        const wanted = nextRange();
        if (wanted.start === range.start && wanted.end === range.end && !askedAgain()) return;
        range = wanted;
      }
    } finally {
      busy = false;
    }
  };

  /** After a scroll or resize: draws again only when the window moves. */
  const follow = () => {
    if (!busy) {
      const wanted = nextRange();
      if (wanted.start === range.start && wanted.end === range.end) return;
      range = wanted;
    }
    layout();
  };

  const start = () => {
    frame = 0;
    if (!element.isConnected) {
      frame = requestAnimationFrame(start);
      return;
    }
    started = true;
    const parent = scrollParent(element);
    scroller = parent;
    let width = element.clientWidth;
    const resized = new ResizeObserver(() => {
      if (element.clientWidth !== width) {
        width = element.clientWidth;
        heights = new Map();
        layout();
      } else follow();
    });
    resized.observe(element);
    if (parent) resized.observe(parent);
    const target = parent ?? window;
    const onScroll = () => follow();
    target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    stop = () => {
      resized.disconnect();
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
    layout();
  };

  element.addEventListener("focusin", (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-trash-item]");
    const id = row?.getAttribute("data-trash-item") ?? undefined;
    if (id === focused) return;
    focused = id;
    layout();
  });
  element.addEventListener("focusout", (event) => {
    if (event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) return;
    if (focused === undefined) return;
    focused = undefined;
    layout();
  });

  draw();
  place(element);
  start();

  return {
    element,
    update(next) {
      if (next.highlight !== props.highlight) pendingFocus = next.highlight;
      props = next;
      layout();
    },
    unmount() {
      if (frame) cancelAnimationFrame(frame);
      stop?.();
      for (const row of rows.values()) row.dispose();
      rows.clear();
      element.remove();
    },
  };
}

/**
 * One item: type icon, title, where it came from, when, and its removal date; Restore and Delete
 * (Delete on the focused row too). On the highlighted row Restore's border takes `input` in light
 * and `muted-foreground` in dark, since `border` matches `muted` there and `input` is too close to
 * it. Restore refused (spec 05-shell §4.6: `singletonExists`, root refusing the card) is
 * `aria-disabled` with the reason as tooltip and `aria-description`. `current` reads the list's
 * latest props.
 */
function binRow(first: BinItem, current: () => BinListProps): Row {
  const strings = () => current().strings;
  const li = h("li", { tabindex: -1, "data-trash-item": first.id });
  const iconBox = h("span", {
    "aria-hidden": "true",
    class: "flex shrink-0 text-muted-foreground",
  });
  const title = h("p", { class: "truncate text-sm font-medium text-foreground" });
  const details = h("p", { class: "text-xs text-muted-foreground" });
  const restore = textButton("");
  const baseRestore = restore.className;
  const remove = textButton("", "ghost", {}, "text-destructive");
  li.append(
    iconBox,
    h("div", { class: rowListText }, title, details),
    h("div", { class: rowListActions }, restore, remove),
  );
  let icon: Disposable | undefined;
  let iconType: string | undefined;
  let blocked: string | undefined;
  let shown: readonly [BinItem, number, number, boolean, ShellStrings] | undefined;
  const row: Row = {
    li,
    item: first,
    sync(item, position, size, highlighted) {
      row.item = item;
      const s = strings();
      const next = [item, position, size, highlighted, s] as const;
      if (shown?.every((value, i) => value === next[i])) return;
      shown = next;
      if (iconType !== item.type) {
        iconType = item.type;
        icon?.unmount();
        icon = current().mountIcon(iconBox, getCardType(item.type)?.icon ?? UNKNOWN_ICON, 16);
      }
      blocked = item.refusal ? refusalText(s, item.refusal) : undefined;
      setAttrs(li, {
        "aria-posinset": position,
        "aria-setsize": size,
        class: cn(rowListItem, focusRing, highlighted && "bg-muted"),
      });
      title.textContent = item.title;
      title.title = item.title;
      details.textContent = binDetails(s, item, current().archive);
      restore.textContent = s.restore;
      setAttrs(restore, {
        "aria-disabled": blocked ? "true" : null,
        "aria-description": blocked ?? null,
        [TIP_ATTR]: blocked ?? null,
      });
      restore.className = cn(
        baseRestore,
        highlighted && "!border-input dark:!border-muted-foreground",
        blocked && "cursor-not-allowed opacity-50",
      );
      remove.textContent = s.binDelete;
    },
    dispose() {
      shown = undefined;
      icon?.unmount();
      icon = undefined;
      iconType = undefined;
    },
  };
  restore.addEventListener("click", () => {
    if (!blocked) current().onRestore(row.item);
  });
  remove.addEventListener("click", () => current().onDelete(row.item));
  li.addEventListener("keydown", (event) => {
    if (event.key !== "Delete" || event.repeat) return;
    event.preventDefault();
    current().onDelete(row.item);
  });
  return row;
}
