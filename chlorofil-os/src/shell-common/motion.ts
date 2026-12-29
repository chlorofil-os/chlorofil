/**
 * The motion scale (spec 05-shell §9), one knob for the speed of every shell motion: 1.5 slower,
 * 0.5 faster, 0 none. An app sets `--chlorofil-motion-scale` from CSS on any ancestor of the mount,
 * or through the `motionScale` option. The CSS-timed motion reads it in the preset's `duration-*`
 * and `animate-*` tokens; the JS-timed motion multiplies its base duration by `motionMs`.
 */

const MOTION_SCALE_PROPERTY = "--chlorofil-motion-scale";

/** `value` as a motion scale: at least 0; undefined when it is not finite. */
function scaleOf(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : undefined;
}

/**
 * The motion scale `el` inherits (the document's root element when none or not connected): 1 when
 * unset or not a number, negatives as 0.
 */
export function motionScale(el?: Element | null): number {
  const from = el?.isConnected ? el : document.documentElement;
  const raw = getComputedStyle(from).getPropertyValue(MOTION_SCALE_PROPERTY).trim();
  return scaleOf(raw === "" ? undefined : Number(raw)) ?? 1;
}

/** `baseMs` scaled by the motion scale `el` inherits. */
export function motionMs(baseMs: number, el?: Element | null): number {
  return baseMs * motionScale(el);
}

export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Whether motion plays for `el`: no reduced motion, and the scale it inherits is above 0. */
export function motionAllowed(el?: Element | null): boolean {
  return !reducedMotion() && motionScale(el) > 0;
}

/**
 * The inline style for the `motionScale` option. An unset or non-finite one sets nothing, so the
 * property inherits from the page's CSS.
 */
function motionStyleOf(scale: number | undefined): Record<string, string> {
  const value = scaleOf(scale);
  return value === undefined ? {} : { [MOTION_SCALE_PROPERTY]: String(value) };
}

/** Puts the `motionScale` option on `el`; returns the function that removes what it put. */
export function applyMotionScale(el: HTMLElement, scale: number | undefined): () => void {
  const value = motionStyleOf(scale)[MOTION_SCALE_PROPERTY];
  if (value === undefined) return () => undefined;
  el.style.setProperty(MOTION_SCALE_PROPERTY, value);
  return () => el.style.removeProperty(MOTION_SCALE_PROPERTY);
}
