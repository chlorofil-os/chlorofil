/**
 * Zoom as a view transition (decision 184, spec 02-card-types §1 "Motion", DS §1.7): the focus
 * change of a zoom runs inside `document.startViewTransition` when the browser has it and motion is
 * allowed; the element zoomed from (the clicked tile, or the stage body on a zoom out) and the one
 * zoomed to (the stage body, or the tile of the card left) share `view-transition-name:
 * chlorofil-zoom`, so the tile morphs into the stage and back. The stage end is the body under the
 * title bar, which stays in place; the morph is a solid box from one box to the other, its fill,
 * edge and corners turning from one end's look to the other's, the page itself does not
 * cross-fade. A document transition sees no names inside shadow trees, so the
 * Web Components shell passes a `scope` (an element in the same shadow tree as both, connected
 * throughout) and the transition is that element's (`Element.startViewTransition`); without it
 * there, no transition. A zoom in from a tile takes `ZOOM_IN_MS` with `ZOOM_IN_EASE`, other
 * zooms 220ms `ease-out-expo`, both times the motion scale (decision 207), set on the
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
 * A zoom in's reveal, as shares of its time: the tile's image, filling the growing card, fades out
 * by `ZOOM_IN_OLD_GONE` while the card keeps growing as a solid surface; the stage's image (drawn unscaled
 * inside the card, so it never shows stretched) fades in from `ZOOM_IN_NEW_FROM` to
 * `ZOOM_IN_NEW_SHOWN`; the marked chrome swaps at `ZOOM_IN_SWAP`.
 */
const ZOOM_IN_OLD_GONE = 0.2;
const ZOOM_IN_NEW_FROM = 0.12;
const ZOOM_IN_NEW_SHOWN = 0.5;
const ZOOM_IN_SWAP = 0.3;

/** `transition-state` (DS §1.7): duration, before the motion scale (decision 207), and curve. */
export const ZOOM_MS = 220;
export const ZOOM_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * Every zoom in from a tile to the stage, at any depth: a longer duration and a curve that starts
 * moving at once without the front-loaded jump of `ZOOM_EASE`, so the card is seen to grow.
 */
export const ZOOM_IN_MS = 320;
export const ZOOM_IN_EASE = "cubic-bezier(0.2, 0, 0, 1)";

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
  readonly skipTransition: () => void;
}

type StartViewTransition = (update: () => Promise<void>) => ViewTransitionLike;

let running = 0;

/** The scoped zooms whose focus change has not run yet: the old state is still being captured. */
const waiting = new Set<ViewTransitionLike>();

/**
 * Makes every zoom that still waits to apply its focus change apply it now, without its animation;
 * one that has applied it plays on. The page takes input while a scoped zoom waits, so what acts
 * on the focused card (the quick switcher's commands, spec 05-shell §2.7) calls this as it opens,
 * or it would act on the card being left.
 */
export function landZooms(): void {
  for (const transition of [...waiting]) transition.skipTransition();
}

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
}

/** `el`'s border box relative to `owner` (the viewport for the document), or null. */
function boxIn(owner: Element | Document, el: Element | null | undefined): Box | null {
  if (!el) return null;
  const box = el.getBoundingClientRect();
  const origin = owner instanceof Element ? owner.getBoundingClientRect() : { left: 0, top: 0 };
  return {
    left: box.left - origin.left,
    top: box.top - origin.top,
    width: box.width,
    height: box.height,
  };
}

/** `box`'s area, 0 for none. */
const area = (box: Box | null): number => (box ? box.width * box.height : 0);

/** The moving card's fill, edge and corners at one end of a zoom (`zoomLook`). */
interface ZoomLook {
  readonly surface: string;
  readonly edge: string;
  readonly radius: string;
}

/** The corners of a box, in `border-radius` shorthand order. */
const CORNERS = [
  ["top", "left"],
  ["top", "right"],
  ["bottom", "right"],
  ["bottom", "left"],
] as const;

/**
 * The corner radii `el` is seen with: its own, or where it has none and sits flush in that corner
 * of its nearest clipping ancestor (the stage body in the rounded stage frame), the ancestor's
 * radius inside its border.
 */
function cornersOf(el: Element): string {
  const box = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  let clip = el.parentElement;
  while (clip) {
    const s = getComputedStyle(clip);
    if (s.overflowX !== "visible" || s.overflowY !== "visible") break;
    clip = clip.parentElement;
  }
  const outer = clip?.getBoundingClientRect();
  const clipStyle = clip ? getComputedStyle(clip) : null;
  return CORNERS.map(([v, h]) => {
    const own = parseFloat(style.getPropertyValue(`border-${v}-${h}-radius`)) || 0;
    if (own > 0 || !outer || !clipStyle) return `${String(own)}px`;
    if (Math.abs(outer[v] - box[v]) > 2 || Math.abs(outer[h] - box[h]) > 2) return "0px";
    const radius = parseFloat(clipStyle.getPropertyValue(`border-${v}-${h}-radius`)) || 0;
    const border = parseFloat(clipStyle.getPropertyValue(`border-${v}-width`)) || 0;
    return `${String(Math.max(0, radius - border))}px`;
  }).join(" ");
}

/** Whether a computed color is fully transparent. */
const clear = (color: string): boolean =>
  color === "transparent" || /[,/]\s*0\)$/.test(color.replace(/\s+\)/, ")"));

/**
 * The element that paints end `el`: `el` itself, or, while it paints nothing (no background, no
 * border), its child (light or shadow) that fills the same box, as the Web Components shell's
 * `<chlorofil-card>` host whose `<article>` draws the tile.
 */
function paintedOf(el: Element): Element {
  let at = el;
  for (;;) {
    const style = getComputedStyle(at);
    if (!clear(style.backgroundColor) || (parseFloat(style.borderTopWidth) || 0) > 0) return at;
    const box = at.getBoundingClientRect();
    const children = [...(at.shadowRoot?.children ?? []), ...at.children];
    const fill = children.find((child) => {
      const r = child.getBoundingClientRect();
      return (
        Math.abs(r.left - box.left) <= 1 &&
        Math.abs(r.top - box.top) <= 1 &&
        Math.abs(r.width - box.width) <= 1 &&
        Math.abs(r.height - box.height) <= 1
      );
    });
    if (!fill) return at;
    at = fill;
  }
}

/**
 * The moving card's look at end `el` (the tile, or the stage body), so it starts as the tile it
 * was and arrives as the stage it becomes: `--chlorofil-zoom-surface` (a fill) and
 * `--chlorofil-zoom-edge` (a `box-shadow`) as `el` inherits them, as `--chlorofil-motion-scale`
 * (DS §1.7); unset, the background of the element that paints `el` (`paintedOf`; the `card`
 * surface when it has none) and its border as an inset ring; and the corners it is seen with
 * (`cornersOf`). Read from the ends because the transition's pseudo-elements hang off the document
 * element (or the scope), outside the mount's container where an app sets them.
 */
function zoomLook(el: Element | null | undefined): ZoomLook {
  if (!el) return { surface: "hsl(var(--card))", edge: "none", radius: "0px" };
  const painted = paintedOf(el);
  const style = getComputedStyle(painted);
  const read = (name: string): string => style.getPropertyValue(name).trim();
  const background = style.backgroundColor;
  const width = parseFloat(style.borderTopWidth) || 0;
  const ring = `inset 0 0 0 ${String(width)}px ${width > 0 ? style.borderTopColor : "transparent"}`;
  return {
    surface:
      read("--chlorofil-zoom-surface") || (clear(background) ? "hsl(var(--card))" : background),
    edge: read("--chlorofil-zoom-edge") || ring,
    radius: cornersOf(painted),
  };
}

/**
 * The shared element's group at `box`: its geometry, on a solid surface with the edge and corners
 * of that end (`look`), so the morph reads as one card growing or shrinking, not two snapshots
 * fading.
 */
const placed = (box: Box, look: ZoomLook): Keyframe => ({
  transform: `translate(${String(box.left)}px, ${String(box.top)}px)`,
  width: `${String(box.width)}px`,
  height: `${String(box.height)}px`,
  backgroundColor: look.surface,
  boxShadow: look.edge,
  borderRadius: look.radius,
  overflow: "hidden",
});

/** Keeps a snapshot at one opacity for the whole transition. */
const held = (opacity: number): Keyframe[] => [{ opacity }, { opacity }];

/**
 * Sets every view-transition animation of `owner` (the document or the scope) to the zoom's time
 * times the motion `scale` — `ZOOM_IN_MS` and `ZOOM_IN_EASE` for a zoom in, `transition-state`
 * otherwise — and makes only the shared element move: the page snapshot (`root`) does not
 * cross-fade — a zoom in keeps the page left on screen until the grown tile covers it, a zoom out
 * shows the page arrived at under the shrinking frame. The shared element's group morphs from one
 * end's box and look to the other's (`looks`). On a zoom in the tile's image fills the box and fades
 * out by `ZOOM_IN_OLD_GONE`, the stage's, drawn unscaled from its top-left corner, fades in from
 * `ZOOM_IN_NEW_FROM` to `ZOOM_IN_NEW_SHOWN`, and the marked chrome (`swaps`) swaps old for new in
 * one frame at `ZOOM_IN_SWAP`. On a zoom out both fill the box, the old one gone at once and the
 * new one fading in once the box has arrived (`OLD_GONE`, `NEW_FROM`), and the chrome swaps at
 * once. Both ends the same box (a jump): with `slide` (its step in tree order) the old image
 * slides out and the new one in across the box, which clips them; without, they cross-fade.
 */
function retime(
  owner: Element | Document,
  zoomIn: boolean,
  ends: { readonly from: Box | null; readonly to: Box | null },
  scale: number,
  looks: { readonly from: ZoomLook; readonly to: ZoomLook },
  slide: SlideStep | undefined,
  swaps: ReadonlySet<string>,
): void {
  const jump = sameBox(ends.from, ends.to);
  const growing = zoomIn && !jump;
  const duration = (growing ? ZOOM_IN_MS : ZOOM_MS) * scale;
  const easing = growing ? ZOOM_IN_EASE : ZOOM_EASE;
  const host = owner instanceof Document ? owner.documentElement : owner;
  const animations =
    owner instanceof Element ? owner.getAnimations({ subtree: true }) : owner.getAnimations();
  for (const animation of animations) {
    const effect = animation.effect;
    const pseudo = effect instanceof KeyframeEffect ? effect.pseudoElement : null;
    if (!(effect instanceof KeyframeEffect) || !pseudo?.startsWith("::view-transition")) continue;
    effect.updateTiming({ duration, easing });
    if (pseudo === "::view-transition-old(root)") effect.setKeyframes(held(zoomIn ? 1 : 0));
    if (pseudo === "::view-transition-new(root)") effect.setKeyframes(held(zoomIn ? 0 : 1));
  }
  if (ends.from && ends.to) {
    host.animate([placed(ends.from, looks.from), placed(ends.to, looks.to)], {
      duration,
      easing,
      pseudoElement: `::view-transition-group(${ZOOM_TRANSITION_NAME})`,
    });
  }
  const swapAt = zoomIn ? ZOOM_IN_SWAP : 0;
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
  const fit = (opacity: number, offset: number, shift = 0): Keyframe => ({
    height: "100%",
    objectFit: "cover",
    objectPosition: "left top",
    transform: `translateX(${String(shift * 100)}%)`,
    opacity,
    offset,
  });
  const native = (end: Box | null, opacity: number, offset: number): Keyframe => ({
    width: end ? `${String(end.width)}px` : "100%",
    height: end ? `${String(end.height)}px` : "100%",
    objectFit: "fill",
    transform: "none",
    opacity,
    offset,
  });
  if (growing) {
    host.animate([fit(1, 0), fit(0, ZOOM_IN_OLD_GONE), fit(0, 1)], {
      duration,
      pseudoElement: `::view-transition-old(${ZOOM_TRANSITION_NAME})`,
    });
    host.animate(
      [
        native(ends.to, 0, 0),
        native(ends.to, 0, ZOOM_IN_NEW_FROM),
        native(ends.to, 1, ZOOM_IN_NEW_SHOWN),
        native(ends.to, 1, 1),
      ],
      { duration, pseudoElement: `::view-transition-new(${ZOOM_TRANSITION_NAME})` },
    );
    return;
  }
  if (jump && slide) {
    host.animate([fit(1, 0, 0), fit(1, 1, -slide)], {
      duration,
      easing: ZOOM_EASE,
      pseudoElement: `::view-transition-old(${ZOOM_TRANSITION_NAME})`,
    });
    host.animate([fit(1, 0, slide), fit(1, 1, 0)], {
      duration,
      easing: ZOOM_EASE,
      pseudoElement: `::view-transition-new(${ZOOM_TRANSITION_NAME})`,
    });
    return;
  }
  host.animate(jump ? [fit(1, 0), fit(0, 1)] : [fit(1, 0), fit(0, OLD_GONE), fit(0, 1)], {
    duration,
    pseudoElement: `::view-transition-old(${ZOOM_TRANSITION_NAME})`,
  });
  host.animate(
    jump ? [fit(0, 0), fit(1, 1)] : [fit(0, 0), fit(0, NEW_FROM), fit(1, NEW_SHOWN), fit(1, 1)],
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
  const sourceLook = zoomLook(source ?? (owner instanceof Element ? owner : null));
  const paints = source instanceof HTMLElement ? source.style.contentVisibility : "";
  if (source instanceof HTMLElement) source.style.contentVisibility = "visible";
  nameOf(source, ZOOM_TRANSITION_NAME);
  const before = swapParts(owner);
  for (const [key, el] of before) nameOf(el, swapName(key));
  let after = new Map<string, Element>();
  let target: Element | null | undefined = null;
  const transition = (start as StartViewTransition).call(owner, async () => {
    waiting.delete(transition);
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
    waiting.add(transition);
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
      const targetBox = boxIn(owner, target);
      const zoomIn = area(sourceBox) < area(targetBox);
      const swaps = new Set([...before.keys(), ...after.keys()]);
      const looks = { from: sourceLook, to: target ? zoomLook(target) : sourceLook };
      retime(owner, zoomIn, { from: sourceBox, to: targetBox }, scale, looks, slide, swaps);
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
