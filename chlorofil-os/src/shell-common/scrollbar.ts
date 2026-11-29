/**
 * The scrollbar's width as a CSS custom property (decision 218): the stage and dock bodies reserve
 * the scrollbar gutter on both edges (`scrollbar-gutter: stable both-edges`), which adds the
 * scrollbar's width to their left and right padding only. CSS cannot read that width (thin, 10–11px
 * on most desktops; 0 with overlay scrollbars), so a mount measures it once on a probe with the
 * shells' thin scrollbar and publishes it as `--chlorofil-scrollbar`; the bodies' side padding is
 * their scroll padding minus it, so every side of their content matches.
 */

/** The custom property the measured width goes on. */
export const SCROLLBAR_PROPERTY = "--chlorofil-scrollbar";

/** The width in px of a thin scrollbar in `doc` (0 for overlay scrollbars or without a body). */
export function thinScrollbarWidth(doc: Document): number {
  const body = doc.body;
  if (!(body instanceof HTMLElement)) return 0;
  const probe = doc.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:absolute;top:-9999px;left:-9999px;width:100px;height:50px;overflow:scroll;scrollbar-width:thin;visibility:hidden";
  body.append(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return Math.max(0, width);
}

/** Puts the thin scrollbar's width on `el` as `--chlorofil-scrollbar`; returns its remover. */
export function applyScrollbarWidth(el: HTMLElement): () => void {
  el.style.setProperty(SCROLLBAR_PROPERTY, `${thinScrollbarWidth(el.ownerDocument)}px`);
  return () => el.style.removeProperty(SCROLLBAR_PROPERTY);
}
