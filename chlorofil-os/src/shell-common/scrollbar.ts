/**
 * The scrollbar's width as a CSS custom property. The stage and dock bodies reserve the scrollbar gutter on both edges,
 * which adds the scrollbar's width to their left and right padding only. CSS cannot read that width (thin, 10–11px on
 * most desktops; 0 with overlay scrollbars), so a mount measures it once on a probe, and the bodies subtract it from
 * their side padding.
 */

const SCROLLBAR_PROPERTY = "--chlorofil-scrollbar";

/** The width in px of a thin scrollbar in `doc` (0 for overlay scrollbars or without a body). */
function thinScrollbarWidth(doc: Document): number {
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

/** Puts the thin scrollbar's width on `el`; returns its remover. */
export function applyScrollbarWidth(el: HTMLElement): () => void {
  el.style.setProperty(SCROLLBAR_PROPERTY, `${thinScrollbarWidth(el.ownerDocument)}px`);
  return () => el.style.removeProperty(SCROLLBAR_PROPERTY);
}
