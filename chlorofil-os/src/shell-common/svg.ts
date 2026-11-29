/**
 * Inline SVG icons (spec 02-card-types §2.1 `IconRef` `{ svg }`), reduced to drawing elements and
 * presentation attributes before any shell draws them; shared by the React shell and the Web
 * Components shell.
 */

/** The SVG namespace. */
export const SVG_NS = "http://www.w3.org/2000/svg";
const ELEMENTS = new Set(["g", "path", "circle", "ellipse", "line", "polyline", "polygon", "rect"]);
const ATTRIBUTES = new Set([
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "width",
  "height",
  "transform",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "fill-rule",
  "clip-rule",
  "opacity",
]);
const UNSAFE_VALUE = /url\s*\(|javascript:|data:|expression\s*\(/i;

/**
 * The children of an `<svg>` root, keeping only drawing elements and presentation attributes
 * (no scripts, links, styles, event handlers, `url()` references or foreign content). "" if the
 * markup is not an SVG document.
 */
export function sanitizeSvg(markup: string): string {
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const root = doc.documentElement;
  if (root.namespaceURI !== SVG_NS || root.localName !== "svg") return "";
  const out = document.createElementNS(SVG_NS, "g");
  const copy = (from: Element, to: Element) => {
    for (const child of from.children) {
      if (child.namespaceURI !== SVG_NS || !ELEMENTS.has(child.localName)) continue;
      const clean = document.createElementNS(SVG_NS, child.localName);
      for (const attr of child.attributes) {
        if (
          attr.namespaceURI === null &&
          ATTRIBUTES.has(attr.name) &&
          !UNSAFE_VALUE.test(attr.value)
        ) {
          clean.setAttribute(attr.name, attr.value);
        }
      }
      copy(child, clean);
      to.append(clean);
    }
  };
  copy(root, out);
  return out.innerHTML;
}
