/**
 * Card move motion (decision 190, spec 05-shell §9, DS §1.7): when the set or order of the cards a
 * shell shows changes in place (a reorder, a move in or out, an add, a delete or restore, undo and
 * redo of those, a sync change), the tiles, icon cells, layout items and tree rows glide instead of
 * jumping. FLIP: every tracked element's layout position is kept (offsets, so transforms and
 * scrolling do not count); a DOM change that adds or removes a tracked element is seen by a
 * `MutationObserver` before the frame paints, the new positions are measured and each element that
 * stayed but moved plays a translate from its old place over `transition-state` (Web Animations
 * API, composited on top of its own transform); an element that appears fades and scales in from
 * 96% over `transition-enter`. A leaving tile (decision 197) fades and scales out to 96% over
 * `transition-enter`: the shell holds an inert copy of it as it leaves (`holdExit`, before its
 * content is torn down), and the scope that sees it removed shows the copy where the tile was,
 * non-interactive, out of the flow, until the exit ends. Other leaving elements (icon cells,
 * rows) go at once; the siblings closing the gap show the change.
 *
 * Not a move: a change of scope (the stage's focused card: a zoom replaces the content), the first
 * render and the frames that settle it, the card being dragged (the drop places it, the browser's
 * drag image is its motion), more than `MAX_TRACKED` elements in the scope or `MAX_MOVED` moving at
 * once, and elements outside the viewport (exits likewise). Under `prefers-reduced-motion: reduce`
 * or the motion scale 0 nothing animates and no copy is held; every duration, and the settle
 * window after a scope change, is scaled by the motion scale (decision 207, `motionMs`).
 * A zoom can outlast the scaled settle window. The view transition and the paint that lifts
 * the React or Lit stage's data-zoom-pending tile limit also update positions without motion.
 * Framework-free: all shells call `cardMotion` on their own DOM.
 */
import { CARD_ATTR, SIZE_ATTR } from "@/core";
import { cardExitLayer } from "./classes";
import { inertCopy } from "./inertCopy";
import { motionAllowed, motionMs, motionScale, reducedMotion } from "./motion";
import { ZOOM_EASE, ZOOM_MS, zoomSettled } from "./zoomTransition";

/** `transition-enter` (DS §1.7): an element appearing. */
export const ENTER_MS = 150;
/** The curve of `transition-enter`. */
export const ENTER_EASE = "ease-out";
/** The scale an entering element starts from. */
const ENTER_SCALE = 0.96;

/**
 * After a scope change or the first attach, changes only update the positions for this long,
 * before the motion scale: the zoom's own motion is settling.
 */
const SETTLE_MS = 300;
/** A key gone for less than this and back is the same element redrawn, not an entry. */
const GRACE_MS = 300;
/** Above this many tracked elements a scope keeps no positions and animates nothing. */
const MAX_TRACKED = 600;
/** Above this many moved elements no move animates. */
const MAX_MOVED = 150;

/**
 * What the motion tracks: the shells' card frames (tile, icon tile, preview and layout rows,
 * calendar and timeline items; not view containers, `data-size`, nor inline reference tiles), the
 * tree rows, and the Web Components shell's tile elements (`<chlorofil-card size="thumbnail">`).
 */
export const MOTION_SELECTOR = `[${CARD_ATTR}]:not([${SIZE_ATTR}]):not([data-inline-tile]), [data-tree-id], [card-id][size="thumbnail"]`;

/** Marks a scope's root element: tracked elements inside a nested scope are that scope's. */
export const MOTION_SCOPE_ATTR = "data-motion-scope";

/** Marks a leaving tile's exit copy (decision 197); its value is the tile's card id. */
export const CARD_EXIT_ATTR = "data-card-exit";

/**
 * Leaving tiles and their inert copies, until the scope that owned the tile plays one or the task
 * ends (decision 197).
 */
const held = new Map<Element, HTMLElement>();

/**
 * Holds an inert copy of tile `el` for its exit (decision 197). A shell calls it as the tile
 * leaves the DOM, before its content is torn down: the Web Components tile from its
 * `disconnectedCallback`, the React tile from a layout-effect cleanup. The scope whose observer
 * sees `el` removed plays the copy; one no scope claims (a zoom, a move in place) is dropped after
 * the current task. Nothing is held under reduced motion.
 */
export function holdExit(el: HTMLElement): void {
  if (!motionAllowed(el)) return;
  const [copy] = inertCopy(el, el.ownerDocument);
  if (!(copy instanceof HTMLElement) || !copy.hasChildNodes()) return;
  if (held.size === 0) setTimeout(() => held.clear());
  held.set(el, copy);
}

/** A held tile removed inside `node`, and the element it was removed from. */
interface Leaving {
  readonly el: Element;
  readonly copy: HTMLElement;
  readonly from: Node;
}

/** The held tiles `node` (removed from `from`) is or contains. */
function heldIn(node: Node, from: Node): Leaving[] {
  const out: Leaving[] = [];
  for (const [el, copy] of held) {
    if (node === el || node.contains(el)) out.push({ el, copy, from });
  }
  return out;
}

/** The card id of a tracked element. */
function idOf(el: Element): string {
  return (
    el.getAttribute(CARD_ATTR) ??
    el.getAttribute("data-tree-id") ??
    el.getAttribute("card-id") ??
    ""
  );
}

/** Where a tracked element was: its key's position relative to its reference, or when it left. */
interface Place {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly gone: number;
}

/** A tracked element as measured now. */
interface Measured {
  readonly el: HTMLElement;
  readonly id: string;
  readonly parent: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly twice: boolean;
}

export interface CardMotionOptions {
  /**
   * The element whose size change re-measures the scope and the reference of top-level positions;
   * default `root` itself (an element) or a shadow root's host.
   */
  readonly box?: HTMLElement;
  /**
   * The scope: a change of it is not a move (the stage's focused card); default `root`'s
   * `data-chlorofil-card`, else none.
   */
  readonly scope?: () => string;
}

/** One `ResizeObserver` for every scope: its callbacks by box. */
const resized = new Map<Element, () => void>();
let resizeObserver: ResizeObserver | null = null;

function observeSize(box: Element, refresh: () => void): () => void {
  if (typeof ResizeObserver === "undefined") return () => undefined;
  resizeObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) resized.get(entry.target)?.();
  });
  resized.set(box, refresh);
  resizeObserver.observe(box);
  return () => {
    resized.delete(box);
    resizeObserver?.unobserve(box);
  };
}

/** The layout position of `el` (offsets up its offset parents), memoised in `seen` for one pass. */
function layoutPos(
  el: HTMLElement,
  seen: Map<Element, readonly [number, number]>,
): readonly [number, number] {
  const known = seen.get(el);
  if (known) return known;
  const parent = el.offsetParent;
  const base = parent instanceof HTMLElement ? layoutPos(parent, seen) : ([0, 0] as const);
  const pos = [base[0] + el.offsetLeft, base[1] + el.offsetTop] as const;
  seen.set(el, pos);
  return pos;
}

/** The translate part of `el`'s current transform. */
function translateOf(el: Element): readonly [number, number] {
  const transform = getComputedStyle(el).transform;
  if (!transform || transform === "none") return [0, 0];
  const m = new DOMMatrixReadOnly(transform);
  return [m.m41, m.m42];
}

function inViewport(el: Element, dx = 0, dy = 0): boolean {
  const r = el.getBoundingClientRect();
  const w = window.innerWidth;
  const h = window.innerHeight;
  const hit = (left: number, top: number) =>
    left < w && left + r.width > 0 && top < h && top + r.height > 0;
  return hit(r.left, r.top) || hit(r.left + dx, r.top + dy);
}

/**
 * The element that moves for tracked element `el`: a card's Open button in a table cell (a
 * thumbnail's `table` preview row, decision 189) moves as its row, whose `relative` box holds the
 * button's row-wide overlay; a transform on the button would make the button that overlay's
 * containing block and shrink the row's click target to the title cell while the motion runs. A
 * row that is tracked itself (a layout table row) keeps `el`.
 */
function moverOf(el: HTMLElement): HTMLElement {
  const row = el.parentElement?.closest("td")?.parentElement;
  return row instanceof HTMLElement && row.tagName === "TR" && !row.matches(MOTION_SELECTOR)
    ? row
    : el;
}

function hasTracked(node: Node): boolean {
  return (
    node instanceof Element &&
    (node.matches(MOTION_SELECTOR) || node.querySelector(MOTION_SELECTOR) !== null)
  );
}

/**
 * Animates the card moves inside `root` (an element or a shadow root) until the returned function
 * is called (decision 190). See the module comment for what moves and what does not.
 */
export function cardMotion(root: HTMLElement | ShadowRoot, options: CardMotionOptions = {}) {
  const box = options.box ?? (root instanceof ShadowRoot ? (root.host as HTMLElement) : root);
  const scopeOf =
    options.scope ?? (() => (root instanceof Element ? (root.getAttribute(CARD_ATTR) ?? "") : ""));
  const places = new Map<string, Place>();
  const moving = new Map<HTMLElement, Animation>();
  let scope = scopeOf();
  let settleUntil = performance.now() + motionMs(SETTLE_MS, box);
  let zoom: Promise<void> | undefined;
  let paint = 0;
  let dragged: string | null = null;
  let frame = 0;

  /**
   * Every tracked element now, keyed by its tracked ancestor's id and its own; null when too many.
   */
  const measure = (): Map<string, Measured> | null => {
    const found = root.querySelectorAll<HTMLElement>(MOTION_SELECTOR);
    if (found.length > MAX_TRACKED) return null;
    const seen = new Map<Element, readonly [number, number]>();
    const origin = layoutPos(box, seen);
    const out = new Map<string, Measured>();
    for (const tracked of found) {
      const el = moverOf(tracked);
      const id = idOf(tracked);
      if (!id || id === scope || (el.offsetParent === null && el.getClientRects().length === 0)) {
        continue;
      }
      const owner = el.parentElement?.closest(`[${MOTION_SCOPE_ATTR}]`) ?? null;
      if (owner !== (root instanceof Element ? root : null)) continue;
      const above = tracked.parentElement?.closest<HTMLElement>(MOTION_SELECTOR);
      const ref = above && root.contains(above) ? above : null;
      const [x, y] = layoutPos(el, seen);
      const [rx, ry] = ref ? layoutPos(ref, seen) : origin;
      const parent = ref ? idOf(ref) : "";
      const key = `${parent}/${id}`;
      const twice = out.has(key);
      out.set(key, {
        el,
        id,
        parent,
        x: x - rx,
        y: y - ry,
        w: el.offsetWidth,
        h: el.offsetHeight,
        twice,
      });
    }
    return out;
  };

  /** Keeps `now` as the known places; keys no longer there are kept as gone for `GRACE_MS`. */
  const keep = (now: Map<string, Measured> | null, at: number) => {
    if (!now) {
      places.clear();
      return;
    }
    for (const [key, place] of places) {
      if (now.has(key)) continue;
      if (!place.gone) places.set(key, { ...place, gone: at });
      else if (at - place.gone > GRACE_MS) places.delete(key);
    }
    for (const [key, m] of now) places.set(key, { x: m.x, y: m.y, w: m.w, h: m.h, gone: 0 });
  };

  const stopMoves = () => {
    for (const animation of moving.values()) animation.cancel();
    moving.clear();
  };
  const exits = new Set<HTMLElement>();
  const stopExits = () => {
    for (const layer of exits) layer.remove();
    exits.clear();
  };

  /**
   * Where a held tile leaving from `from` was: its key's last place and the element its position
   * is relative to; null when it is not this scope's, still shown (a redraw or a move in place),
   * dragged, or had no place.
   */
  const exitPlace = (leaving: Leaving, now: Map<string, Measured>) => {
    const { el, from } = leaving;
    const id = idOf(el);
    if (!id || id === scope || id === dragged || !(from instanceof HTMLElement)) return null;
    if (!from.isConnected || !root.contains(from)) return null;
    const owner = from.closest(`[${MOTION_SCOPE_ATTR}]`);
    if (owner !== (root instanceof Element ? root : null)) return null;
    const above = from.closest<HTMLElement>(MOTION_SELECTOR);
    const ref = above && root.contains(above) ? above : null;
    const key = `${ref ? idOf(ref) : ""}/${id}`;
    const was = places.get(key);
    if (now.has(key) || !was || was.gone) return null;
    return { id, from, ref, was };
  };

  /**
   * Shows `copy` where the tile was (`was`, relative to `ref` or the box) inside `from`, the
   * element it left, and fades and scales it out (decision 197) over `transition-enter` times the
   * motion `scale`; the copy goes when it ends.
   */
  const playExit = (
    copy: HTMLElement,
    exit: { id: string; from: HTMLElement; ref: HTMLElement | null; was: Place },
    scale: number,
  ) => {
    const { id, from, ref, was } = exit;
    const layer = from.ownerDocument.createElement("div");
    layer.className = cardExitLayer;
    layer.setAttribute(CARD_EXIT_ATTR, id);
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    layer.style.left = "0px";
    layer.style.top = "0px";
    layer.style.width = `${was.w}px`;
    layer.style.height = `${was.h}px`;
    copy.style.width = "100%";
    copy.style.height = "100%";
    copy.style.margin = "0";
    layer.append(copy);
    from.append(layer);
    const seen = new Map<Element, readonly [number, number]>();
    const [bx, by] = layoutPos(ref ?? box, seen);
    const [fx, fy] = layoutPos(from, seen);
    const fromRect = from.getBoundingClientRect();
    const left = fromRect.left + bx + was.x - fx - from.scrollLeft;
    const top = fromRect.top + by + was.y - fy - from.scrollTop;
    const at = layer.getBoundingClientRect();
    layer.style.left = `${left - at.left}px`;
    layer.style.top = `${top - at.top}px`;
    if (!inViewport(layer)) {
      layer.remove();
      return;
    }
    exits.add(layer);
    const animation = layer.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `scale(${ENTER_SCALE})` },
      ],
      { duration: ENTER_MS * scale, easing: ENTER_EASE, fill: "forwards" },
    );
    const done = () => {
      clearTimeout(timer);
      exits.delete(layer);
      layer.remove();
    };
    const timer = setTimeout(done, (ENTER_MS + 100) * scale);
    animation.addEventListener("finish", done);
  };

  /** Re-measures without animating (a resize, a change that adds or removes no tracked element). */
  const refresh = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!motionAllowed(box)) {
        places.clear();
        return;
      }
      keep(measure(), performance.now());
    });
  };

  const play = (leaving: readonly Leaving[] = []) => {
    cancelAnimationFrame(frame);
    const scale = motionScale(box);
    if (scale === 0 || reducedMotion()) {
      stopMoves();
      stopExits();
      places.clear();
      return;
    }
    const at = performance.now();
    const nextScope = scopeOf();
    const live = [...places.values()].some((p) => !p.gone);
    const deferred = root instanceof Element && root.hasAttribute("data-zoom-pending");
    if (nextScope !== scope || zoom || deferred || paint || at < settleUntil || !live) {
      if (nextScope !== scope) {
        scope = nextScope;
        const pending = zoomSettled();
        zoom = pending;
        void pending.then(() => {
          if (zoom === pending) zoom = undefined;
        });
        settleUntil = at + SETTLE_MS * scale;
        places.clear();
      }
      stopMoves();
      stopExits();
      keep(measure(), at);
      return;
    }
    const carried = new Map<HTMLElement, readonly [number, number]>();
    for (const [el, animation] of moving) {
      const [bx, by] = translateOf(el);
      animation.cancel();
      const [ax, ay] = translateOf(el);
      carried.set(el, [bx - ax, by - ay]);
    }
    moving.clear();
    const now = measure();
    if (!now) {
      places.clear();
      return;
    }
    const moves: { el: HTMLElement; dx: number; dy: number }[] = [];
    const enters: Measured[] = [];
    const entering = new Set<string>();
    for (const [key, m] of now) {
      const was = places.get(key);
      if (!was) entering.add(m.id);
      if (m.twice || m.id === dragged) continue;
      if (!was) {
        enters.push(m);
        continue;
      }
      const [cx, cy] = carried.get(m.el) ?? [0, 0];
      const dx = was.x - m.x + cx;
      const dy = was.y - m.y + cy;
      if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) moves.push({ el: m.el, dx, dy });
    }
    const leaves = leaving.flatMap((each) => {
      const place = exitPlace(each, now);
      if (!place || held.get(each.el) !== each.copy) return [];
      held.delete(each.el);
      return [{ copy: each.copy, ...place }];
    });
    keep(now, at);
    if (leaves.length <= MAX_MOVED)
      for (const { copy, ...exit } of leaves) playExit(copy, exit, scale);
    if (moves.length <= MAX_MOVED) {
      for (const { el, dx, dy } of moves) {
        if (!inViewport(el, dx, dy)) continue;
        const animation = el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
          { duration: ZOOM_MS * scale, easing: ZOOM_EASE, composite: "add" },
        );
        moving.set(el, animation);
        animation.addEventListener("finish", () => {
          if (moving.get(el) === animation) moving.delete(el);
        });
      }
    }
    if (enters.length > MAX_MOVED) return;
    for (const m of enters) {
      if (m.parent && entering.has(m.parent)) continue;
      if (!inViewport(m.el)) continue;
      m.el.animate(
        [
          { opacity: 0, transform: `scale(${ENTER_SCALE})` },
          { opacity: 1, transform: "none" },
        ],
        { duration: ENTER_MS * scale, easing: ENTER_EASE },
      );
    }
  };

  const observer = new MutationObserver((records) => {
    let tracked = false;
    const leaving: Leaving[] = [];
    for (const record of records) {
      if (record.type === "attributes" && record.target === root) {
        cancelAnimationFrame(paint);
        paint = requestAnimationFrame(() => {
          paint = 0;
        });
      }
      if (!tracked && [...record.addedNodes].some(hasTracked)) tracked = true;
      for (const node of record.removedNodes) {
        if (!hasTracked(node)) continue;
        tracked = true;
        if (held.size > 0) leaving.push(...heldIn(node, record.target));
      }
    }
    if (tracked) play(leaving);
    else refresh();
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributeFilter: ["data-zoom-pending"],
  });
  if (root instanceof Element) root.setAttribute(MOTION_SCOPE_ATTR, "");

  const onDragEnd = () => {
    window.removeEventListener("drop", onDragEnd, true);
    window.removeEventListener("dragend", onDragEnd, true);
    setTimeout(() => {
      dragged = null;
    }, 0);
  };
  const onDragStart = (event: Event) => {
    const source = event
      .composedPath()
      .find((target) => target instanceof Element && target.matches(MOTION_SELECTOR));
    dragged = source instanceof Element ? idOf(source) : null;
    window.addEventListener("drop", onDragEnd, true);
    window.addEventListener("dragend", onDragEnd, true);
  };
  root.addEventListener("dragstart", onDragStart, true);
  const offSize = observeSize(box, refresh);
  if (motionAllowed(box)) keep(measure(), performance.now());

  return () => {
    observer.disconnect();
    cancelAnimationFrame(paint);
    if (root instanceof Element) root.removeAttribute(MOTION_SCOPE_ATTR);
    cancelAnimationFrame(frame);
    root.removeEventListener("dragstart", onDragStart, true);
    window.removeEventListener("drop", onDragEnd, true);
    window.removeEventListener("dragend", onDragEnd, true);
    offSize();
    stopMoves();
    stopExits();
  };
}
