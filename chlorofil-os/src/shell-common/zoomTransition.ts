/**
 * Zoom as a view transition (decision 184, spec 02-card-types §1 "Motion", DS §1.7): the focus
 * change of a zoom runs inside `document.startViewTransition` when the browser has it and motion is
 * allowed; the element zoomed from (the clicked tile, or the stage body on a zoom out) and the one
 * zoomed to (the stage body, or the tile of the card left) share `view-transition-name:
 * chlorofil-zoom`, so the tile morphs into the stage and back. The stage end is the body under the
 * title bar, which stays in place; the morph is a solid `card` box from one box to the other, the
 * page itself does not cross-fade. A document transition sees no names inside shadow trees, so the
 * Web Components shell passes a `scope` (an element in the same shadow tree as both, connected
 * throughout) and the transition is that element's (`Element.startViewTransition`); without it
 * there, no transition. 220ms `ease-out-expo` times the motion scale (decision 207), set on the
 * transition's animations themselves, so no document stylesheet is needed; reduced motion or the
 * motion scale 0 runs none. Otherwise the focus changes at once and the stage body plays the
 * `zoomMotion` keyframes; while a transition applies its change, `zoomTransitionRunning()` tells
 * the stage to skip them. Every zoom runs through here: Open, Zoom out, Escape and Alt+Up, the
 * breadcrumb, the quick switcher and a hash change (Back, Forward, a pasted URL:
 * `HashSyncOptions.navigate`, decision 205; `zoomEnds` picks the ends of a focus change to any
 * card).
 */
import type { CardNode } from "@/core";
import { motionScale, reducedMotion } from "./motion";
import { zoomDirection, zoomOutTile } from "./stageHeading";

/** The shared element's name. */
export const ZOOM_TRANSITION_NAME = "chlorofil-zoom";

/**
 * Marks shell chrome that shows the focused card outside the stage body (the React shell's stage
 * title bar, `classic` top bar and navigation panel; the Web Components shell's stage title bar,
 * inside the transition's scope) with a key; during a zoom each marked part is its own layer
 * (`chlorofil-swap-<key>`) that swaps from the old state to the new in one frame at `swapAt`,
 * instead of riding the page snapshot (held to the end of a zoom in). One element per key; inside
 * an element-scoped transition it must be the same node, with a layout box, before and after the
 * update (a removed named element aborts the transition), so a shell that redraws its frame there
 * keeps the marked node and refills it.
 */
export const ZOOM_SWAP_ATTR = "data-zoom-swap";

/** The marked chrome inside `owner` (the document or the scope), by key. */
function swapParts(owner: Element | Document): Map<string, Element> {
  const parts = new Map<string, Element>();
  for (const el of owner.querySelectorAll(`[${ZOOM_SWAP_ATTR}]`)) {
    const key = el.getAttribute(ZOOM_SWAP_ATTR);
    if (key && !parts.has(key)) parts.set(key, el);
  }
  return parts;
}

/** A marked part's transition name. */
const swapName = (key: string): string => `chlorofil-swap-${key}`;

/**
 * When, as a share of the time, a zoom in shows the new state: the chrome swaps and the stage's
 * content has faded in (drawn unscaled inside the growing card, so it never shows stretched).
 */
const ZOOM_IN_SHOWN = 0.15;

/** `transition-state` (DS §1.7): duration, before the motion scale (decision 207), and curve. */
export const ZOOM_MS = 220;
export const ZOOM_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * Tasks to wait, after the focus change, for the zoom's target to appear: a shell may mount the new
 * stage's tiles a task after the change (the framework-free container view, decision 220).
 */
const TARGET_TASKS = 5;

/**
 * `to()` once it finds an element, waiting on tasks (rendering is paused during a transition's
 * update, so no frames run) for at most `TARGET_TASKS`; null or undefined when it never does.
 */
async function targetOf(to: () => Element | null | undefined): Promise<Element | null | undefined> {
  let el = to();
  for (let i = 0; !el && i < TARGET_TASKS; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    el = to();
  }
  return el;
}

/** The part of the `ViewTransition` this module uses. */
interface ViewTransitionLike {
  readonly ready: Promise<void>;
  readonly finished: Promise<void>;
}

type StartViewTransition = (update: () => Promise<void>) => ViewTransitionLike;

let running = 0;

/** The `finished` of every zoom view transition still playing. */
const playing = new Set<Promise<void>>();

/**
 * Resolves once every zoom view transition playing now has finished (at once when none): what the
 * snap-back of a drag returning from a spring zoom waits for (decision 193), as a view transition
 * covers the page until it ends.
 */
export async function zoomSettled(): Promise<void> {
  await Promise.allSettled([...playing]);
}

/** True while a zoom transition applies its focus change: the stage plays no `zoomMotion` then. */
export function zoomTransitionRunning(): boolean {
  return running > 0;
}

function nameOf(el: Element | null | undefined, name: string): void {
  if (el instanceof HTMLElement || el instanceof SVGElement) {
    el.style.setProperty("view-transition-name", name);
  }
}

function clearName(el: Element | null | undefined): void {
  if (el instanceof HTMLElement || el instanceof SVGElement) {
    el.style.removeProperty("view-transition-name");
  }
}

/** A box in the coordinates of a transition's pseudo-element tree. */
interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /**
   * The end's snapshot when the box is only its inner part (the stage body inside its padding):
   * its full size and where the box sits in it, so the image is drawn unscaled, offset, and
   * clipped.
   */
  readonly snapshot?: Inset;
}

/** A snapshot's full size and the offset of the box inside it. */
interface Inset {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The lowest y at which `el` can be seen: the viewport's bottom or a clipping ancestor's, whichever
 * is higher.
 */
function visibleBottom(el: Element): number {
  let bottom = window.innerHeight;
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (getComputedStyle(node).overflowY !== "visible") {
      bottom = Math.min(bottom, node.getBoundingClientRect().bottom);
    }
  }
  return bottom;
}

/**
 * Marks the stage body; a zoom ends on its content area, inside its padding and scrollbar gutter.
 */
const STAGE_BODY_ATTR = "data-stage-body";

/**
 * `el`'s border box relative to `owner` (the viewport for the document), or null; with `inner`, for
 * the stage body, the visible area inside its padding and gutters (where its content sits: its
 * first child's left, the padding's top; the same inset on the right, the padding's bottom above
 * the lowest point it can be seen, `visibleBottom`).
 */
function boxIn(
  owner: Element | Document,
  el: Element | null | undefined,
  inner = false,
): Box | null {
  if (!el) return null;
  const box = el.getBoundingClientRect();
  const origin = owner instanceof Element ? owner.getBoundingClientRect() : { left: 0, top: 0 };
  const outer = {
    left: box.left - origin.left,
    top: box.top - origin.top,
    width: box.width,
    height: box.height,
  };
  if (!inner || !el.hasAttribute(STAGE_BODY_ATTR)) return outer;
  const style = getComputedStyle(el);
  const content = el.firstElementChild?.getBoundingClientRect();
  const x = content ? content.left - box.left : parseFloat(style.paddingLeft) || 0;
  const y = parseFloat(style.paddingTop) || 0;
  const bottom = parseFloat(style.paddingBottom) || 0;
  const width = box.width - 2 * x;
  const shown = Math.min(box.bottom, visibleBottom(el)) - box.top;
  const height = shown - y - bottom;
  if (width <= 0 || height <= 0) return outer;
  return {
    left: outer.left + x,
    top: outer.top + y,
    width,
    height,
    snapshot: { x, y, width: box.width, height: box.height },
  };
}

/** `box`'s area, 0 for none. */
const area = (box: Box | null): number => (box ? box.width * box.height : 0);

/** The moving card's fill and edge (`zoomLook`). */
interface ZoomLook {
  readonly surface: string;
  readonly edge: string;
}

/**
 * The moving card's look for a zoom from `el`: `--chlorofil-zoom-surface` (a fill) and
 * `--chlorofil-zoom-edge` (a `box-shadow`, e.g. an outline ring) as `el` inherits them from any
 * ancestor, as `--chlorofil-motion-scale` (DS §1.7); unset, the `card` surface and no edge. Read
 * from the source because the transition's pseudo-elements hang off the document element (or the
 * scope), outside the mount's container where an app sets them.
 */
function zoomLook(el: Element | null | undefined): ZoomLook {
  const style = el ? getComputedStyle(el) : null;
  const read = (name: string, unset: string): string => {
    const value = style?.getPropertyValue(name).trim() ?? "";
    return value === "" ? unset : value;
  };
  return {
    surface: read("--chlorofil-zoom-surface", "hsl(var(--card))"),
    edge: read("--chlorofil-zoom-edge", "none"),
  };
}

/**
 * The shared element's group at `box`: its geometry, on a solid surface (`look`) with the tile's
 * corner radius, so the morph reads as one card growing or shrinking, not two snapshots fading.
 */
const placed = (box: Box, look: ZoomLook): Keyframe => ({
  transform: `translate(${box.left}px, ${box.top}px)`,
  width: `${box.width}px`,
  height: `${box.height}px`,
  backgroundColor: look.surface,
  boxShadow: look.edge,
  borderRadius: "0.5rem",
  overflow: "hidden",
});

/** Keeps a snapshot at one opacity for the whole transition. */
const held = (opacity: number): Keyframe[] => [{ opacity }, { opacity }];

/**
 * Sets every view-transition animation of `owner` (the document or the scope) to
 * `transition-state` times the motion `scale`, and makes only the shared element move: the page
 * snapshot (`root`) does not cross-fade — a zoom in keeps the page left on screen until the grown
 * tile covers it, a zoom out shows the page arrived at under the shrinking frame — and both images
 * of the shared element fill its morphing box (top-left anchored), the old one gone at once and the
 * new one fading in once the box has arrived (`OLD_GONE`, `NEW_FROM`), so the card's surface morphs
 * without a stretched snapshot; a zoom in to the stage's content area (drawn unscaled, clipped by
 * the box) fades the new one in by `ZOOM_IN_SHOWN` instead. The marked chrome (`swaps`) swaps old
 * for new in one frame, at `ZOOM_IN_SHOWN` on a zoom in, at once otherwise. Both ends the same box
 * (a jump): with `slide` (its step in tree order) the old image slides out and the new one in
 * across the box, which clips them; without, they cross-fade.
 */
function retime(
  owner: Element | Document,
  zoomIn: boolean,
  ends: { readonly from: Box | null; readonly to: Box | null },
  scale: number,
  look: ZoomLook,
  slide: SlideStep | undefined,
  swaps: ReadonlySet<string>,
): void {
  const duration = ZOOM_MS * scale;
  const host = owner instanceof Document ? owner.documentElement : owner;
  const animations =
    owner instanceof Element ? owner.getAnimations({ subtree: true }) : owner.getAnimations();
  for (const animation of animations) {
    const effect = animation.effect;
    const pseudo = effect instanceof KeyframeEffect ? effect.pseudoElement : null;
    if (!(effect instanceof KeyframeEffect) || !pseudo?.startsWith("::view-transition")) continue;
    effect.updateTiming({ duration, easing: ZOOM_EASE });
    if (pseudo === "::view-transition-old(root)") effect.setKeyframes(held(zoomIn ? 1 : 0));
    if (pseudo === "::view-transition-new(root)") effect.setKeyframes(held(zoomIn ? 0 : 1));
  }
  if (ends.from && ends.to) {
    host.animate([placed(ends.from, look), placed(ends.to, look)], {
      duration,
      easing: ZOOM_EASE,
      pseudoElement: `::view-transition-group(${ZOOM_TRANSITION_NAME})`,
    });
  }
  const swapAt = zoomIn ? ZOOM_IN_SHOWN : 0;
  const swap = (from: number, to: number): Keyframe[] => [
    { opacity: from, offset: 0 },
    { opacity: from, offset: swapAt },
    { opacity: to, offset: swapAt },
    { opacity: to, offset: 1 },
  ];
  for (const key of swaps) {
    host.animate(swap(1, 0), {
      duration,
      pseudoElement: `::view-transition-old(${swapName(key)})`,
    });
    host.animate(swap(0, 1), {
      duration,
      pseudoElement: `::view-transition-new(${swapName(key)})`,
    });
  }
  const fit = (end: Box | null, opacity: number, offset: number, shift = 0): Keyframe => {
    const shot = end?.snapshot;
    if (!shot) {
      return {
        height: "100%",
        objectFit: "cover",
        objectPosition: "left top",
        transform: `translateX(${String(shift * 100)}%)`,
        opacity,
        offset,
      };
    }
    return {
      width: `${String(shot.width)}px`,
      height: `${String(shot.height)}px`,
      objectFit: "fill",
      transform: `translate(${String(shift * end.width - shot.x)}px, ${String(-shot.y)}px)`,
      opacity,
      offset,
    };
  };
  const old = (opacity: number, offset: number, shift = 0) =>
    fit(ends.from, opacity, offset, shift);
  const next = (opacity: number, offset: number, shift = 0) => fit(ends.to, opacity, offset, shift);
  const jump = sameBox(ends.from, ends.to);
  if (jump && slide) {
    host.animate([old(1, 0, 0), old(1, 1, -slide)], {
      duration,
      easing: ZOOM_EASE,
      pseudoElement: `::view-transition-old(${ZOOM_TRANSITION_NAME})`,
    });
    host.animate([next(1, 0, slide), next(1, 1, 0)], {
      duration,
      easing: ZOOM_EASE,
      pseudoElement: `::view-transition-new(${ZOOM_TRANSITION_NAME})`,
    });
    return;
  }
  host.animate(jump ? [old(1, 0), old(0, 1)] : [old(1, 0), old(0, OLD_GONE), old(0, 1)], {
    duration,
    pseudoElement: `::view-transition-old(${ZOOM_TRANSITION_NAME})`,
  });
  const unscaled = zoomIn && !!ends.to?.snapshot;
  host.animate(
    jump
      ? [next(0, 0), next(1, 1)]
      : unscaled
        ? [next(0, 0), next(1, ZOOM_IN_SHOWN), next(1, 1)]
        : [next(0, 0), next(0, NEW_FROM), next(1, NEW_SHOWN), next(1, 1)],
    {
      duration,
      pseudoElement: `::view-transition-new(${ZOOM_TRANSITION_NAME})`,
    },
  );
}

/**
 * Whether both ends of a zoom are the same box (within a pixel): a jump to a card with no tile on
 * the stage (a sibling from the tree, the quick switcher) runs from the stage body to the stage
 * body, so nothing moves: the images slide in tree order (`slideStep`), or cross-fade over the
 * whole duration when there is no step, without the solid card's gap between them.
 */
function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return false;
  return (
    Math.abs(a.left - b.left) <= 1 &&
    Math.abs(a.top - b.top) <= 1 &&
    Math.abs(a.width - b.width) <= 1 &&
    Math.abs(a.height - b.height) <= 1
  );
}

/**
 * When the shared element's images show, as shares of the morph's time: the old one is gone by
 * `OLD_GONE`, before the box (eased out, so most of its change is early) has resized much; the new
 * one fades in from `NEW_FROM` to `NEW_SHOWN`, once the box is all but at its end. Between them
 * only the solid surface moves, so neither image shows stretched to the other's box (the tile blown
 * up to the stage, the stage squeezed into the tile).
 */
const OLD_GONE = 0.05;
const NEW_FROM = 0.5;
const NEW_SHOWN = 0.8;

/** A scoped zoom's old-state element and the promise that settles once its capture is done. */
export interface ZoomCapture {
  readonly el: Element;
  readonly done: Promise<void>;
}

/** The old-state element of every scoped zoom transition whose capture is not done yet. */
const capturing = new Map<Element, Promise<void>>();

/**
 * The scoped zoom transitions' old-state elements inside `within` (same tree) whose capture is not
 * done yet, each with the promise that settles once it is (the transition's `ready`). Chromium
 * runs an element-scoped transition's update once the old capture is committed, before the
 * compositor reports it done, and does not pause rendering meanwhile: an old-state element without
 * a layout box in that window aborts the transition ("Prepaint layout check failed"), however long
 * the compositor takes. A shell whose focus change removes the subtree holding one moves it to a
 * kept, invisible place first and removes it once `done` settles.
 */
export function zoomCaptures(within: Node): ZoomCapture[] {
  const out: ZoomCapture[] = [];
  for (const [el, done] of capturing) if (within.contains(el)) out.push({ el, done });
  return out;
}

/**
 * Runs `update` (the focus change; it must apply its DOM change before it returns or settles) as a
 * zoom: inside a view transition from `from()` to `to()` (of `scope()`, else of the document) when
 * supported and motion is allowed (not reduced, the motion scale `from()` inherits above 0), else
 * directly; a scoped one skips `update` when `stale()` says the change no longer applies (the
 * focus moved meanwhile: the later navigation wins) and lists `from()` in `zoomCaptures` until its
 * capture is done; `slide` (from `zoomEnds`) makes a jump between equal boxes slide. Returns
 * whether a view transition ran.
 */
export function zoomTransition(
  update: () => void | Promise<void>,
  {
    from,
    to,
    scope,
    stale,
    slide,
  }: {
    readonly from: () => Element | null | undefined;
    readonly to: () => Element | null | undefined;
    readonly scope?: () => Element | null | undefined;
    readonly stale?: () => boolean;
    readonly slide?: SlideStep | undefined;
  },
): boolean {
  const owner: Element | Document | null | undefined = scope ? scope() : document;
  const start: unknown = owner ? Reflect.get(owner, "startViewTransition") : undefined;
  if (!owner || typeof start !== "function" || reducedMotion()) {
    void update();
    return false;
  }
  const source = from();
  const scale = motionScale(source ?? (owner instanceof Element ? owner : null));
  if (scale === 0) {
    void update();
    return false;
  }
  const sourceBox = boxIn(owner, source);
  const look = zoomLook(source ?? (owner instanceof Element ? owner : null));
  const paints = source instanceof HTMLElement ? source.style.contentVisibility : "";
  if (source instanceof HTMLElement) source.style.contentVisibility = "visible";
  nameOf(source, ZOOM_TRANSITION_NAME);
  const before = swapParts(owner);
  for (const [key, el] of before) nameOf(el, swapName(key));
  let after = new Map<string, Element>();
  let target: Element | null | undefined = null;
  const transition = (start as StartViewTransition).call(owner, async () => {
    clearName(source);
    for (const el of before.values()) clearName(el);
    if (source instanceof HTMLElement) source.style.contentVisibility = paints;
    if (stale?.()) return;
    running += 1;
    try {
      await update();
    } finally {
      running -= 1;
    }
    target = await targetOf(to);
    nameOf(target, ZOOM_TRANSITION_NAME);
    after = swapParts(owner);
    for (const [key, el] of after) nameOf(el, swapName(key));
  });
  if (owner instanceof Element) {
    const captured = transition.ready.then(
      () => undefined,
      () => undefined,
    );
    if (source) {
      capturing.set(source, captured);
      void captured.then(() => {
        if (capturing.get(source) === captured) capturing.delete(source);
      });
    }
  }
  transition.ready.then(
    () => {
      const outerBox = boxIn(owner, target);
      const zoomIn = area(sourceBox) < area(outerBox);
      const targetBox =
        zoomIn && !sameBox(sourceBox, outerBox) ? boxIn(owner, target, true) : outerBox;
      const swaps = new Set([...before.keys(), ...after.keys()]);
      retime(owner, zoomIn, { from: sourceBox, to: targetBox }, scale, look, slide, swaps);
    },
    () => undefined,
  );
  const done = () => {
    clearName(target);
    for (const el of [...before.values(), ...after.values()]) clearName(el);
  };
  const finished = transition.finished.then(done, done);
  playing.add(finished);
  void finished.then(() => playing.delete(finished));
  return true;
}

/**
 * Where a shell finds the ends of a zoom: the stage frame, a tile in it, the state after the
 * change.
 */
export interface ZoomLookup {
  readonly stage: () => Element | null | undefined;
  /** The tile (thumbnail or icon) of card `id` on the stage, or null. */
  readonly tile: (id: string) => Element | null | undefined;
  readonly now: () => { readonly tree: CardNode; readonly focusId: string };
}

/**
 * The ends of a focus change from `left` to `target` as a zoom (spec 02-card-types §1 "Motion"),
 * null when the focus does not change (`target` is the stage card, or the `docked` card, which
 * opens in the dock and leaves the stage as it is, spec 05-shell §1.4): to an ancestor, from the
 * stage frame to the tile of the card on the path left (when the new stage shows one); to any other
 * card (a zoom in or a jump), from its tile when the stage shows it, else the stage frame, to the
 * new stage frame, with its `slide` step in tree order (decision 224).
 */
export function zoomEnds(
  tree: CardNode,
  target: string,
  left: string,
  { stage, tile, now }: ZoomLookup,
  docked?: string,
): {
  readonly from: () => Element | null | undefined;
  readonly to: () => Element | null | undefined;
  readonly slide?: SlideStep;
} | null {
  if (target === docked) return null;
  const direction = zoomDirection(tree, target, left);
  if (direction === null) return null;
  if (direction === "out") {
    return {
      from: stage,
      to: () => {
        const after = now();
        const back = zoomOutTile(after.tree, after.focusId, left);
        return back ? tile(back.thumbnail) : null;
      },
    };
  }
  const slide = slideStep(tree, target, left);
  return { from: () => tile(target) ?? stage(), to: stage, ...(slide ? { slide } : {}) };
}

/**
 * Which way a jump slides: 1 to a card later in tree order (in from the right), -1 to an earlier
 * one.
 */
export type SlideStep = 1 | -1;

/**
 * The step from `left` to `target` in tree order (depth first, as the Cards tree lists them; spec
 * 02-card-types §1, decision 224): siblings and cards under other parents alike; null when either
 * is not in the tree or they are the same card.
 */
export function slideStep(tree: CardNode, target: string, left: string): SlideStep | null {
  let from = -1;
  let to = -1;
  let index = 0;
  const walk = (node: CardNode): void => {
    if (node.id === left) from = index;
    if (node.id === target) to = index;
    index += 1;
    for (const child of node.children) walk(child);
  };
  walk(tree);
  if (from < 0 || to < 0 || from === to) return null;
  return to > from ? 1 : -1;
}
