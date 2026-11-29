/**
 * The motion scale (decision 207, DS §1.7, spec 05-shell §9): one knob for the speed of every
 * shell motion, the CSS custom property `--chlorofil-motion-scale` (default 1; 1.5 slower, 0.5
 * faster, 0 no motion, as `prefers-reduced-motion: reduce`). An app sets it from CSS on any
 * ancestor of the mount, or through the `motionScale` shell option, which puts it on the mount's
 * container (`mountChlorofil`) or host (`<chlorofil-workspace>`, also its `motion-scale`
 * attribute). The CSS-timed motion reads it in the preset's `duration-*` and `animate-*` tokens;
 * the JS-timed motion (Web Animations, the zoom's view transition, the timers guarding them)
 * multiplies its base duration, the DS token, by `motionMs`. Framework-free: all shells call it.
 */

/** The custom property carrying the motion scale. */
export const MOTION_SCALE_PROPERTY = "--chlorofil-motion-scale";

/** `value` as a motion scale: finite and at least 0, else undefined. */
function scaleOf(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : undefined;
}

/**
 * The motion scale `el` inherits (the document's root element when none or not connected): its
 * computed `--chlorofil-motion-scale`, 1 when unset or not a number, negatives as 0.
 */
export function motionScale(el?: Element | null): number {
  const from = el?.isConnected ? el : document.documentElement;
  const raw = getComputedStyle(from).getPropertyValue(MOTION_SCALE_PROPERTY).trim();
  return scaleOf(raw === "" ? undefined : Number(raw)) ?? 1;
}

/** `baseMs` (a DS §1.7 duration) scaled by the motion scale `el` inherits. */
export function motionMs(baseMs: number, el?: Element | null): number {
  return baseMs * motionScale(el);
}

/** Whether the user prefers reduced motion (`prefers-reduced-motion: reduce`). */
export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Whether motion plays for `el`: not under `prefers-reduced-motion: reduce` and the motion scale
 * it inherits is above 0.
 */
export function motionAllowed(el?: Element | null): boolean {
  return !reducedMotion() && motionScale(el) > 0;
}

/**
 * The inline style a shell root or mount container carries for the developer's `motionScale`
 * option: `--chlorofil-motion-scale`, at least 0; an unset or non-finite option sets nothing, so
 * the property inherits from the page's CSS, else 1 applies.
 */
export function motionStyleOf(scale: number | undefined): Record<string, string> {
  const value = scaleOf(scale);
  return value === undefined ? {} : { [MOTION_SCALE_PROPERTY]: String(value) };
}

/**
 * Puts the `motionScale` option on `el` (`motionStyleOf`; nothing when it is unset or not a
 * number, so page CSS or an inline style set by the app stays); returns the function that removes
 * what it put.
 */
export function applyMotionScale(el: HTMLElement, scale: number | undefined): () => void {
  const value = motionStyleOf(scale)[MOTION_SCALE_PROPERTY];
  if (value === undefined) return () => undefined;
  el.style.setProperty(MOTION_SCALE_PROPERTY, value);
  return () => el.style.removeProperty(MOTION_SCALE_PROPERTY);
}
