/**
 * Inert copies of shell elements (decisions 193, 197): a copy that looks like the element but is
 * no card, drop target, focus stop or custom element, for the drag snap-back (`dragReturn.ts`)
 * and a leaving tile's exit (`cardMotion.ts`). Framework-free.
 */
const HTML_NS = "http://www.w3.org/1999/xhtml";

/** Elements a copy leaves out. */
const DROPPED_TAGS = new Set(["script", "style", "link", "template", "dialog", "noscript"]);

/** Elements a copy shows as an empty box of their size (they would load or play again). */
const BOXED_TAGS = new Set(["iframe", "video", "audio", "canvas", "object", "embed"]);

/** Attributes a copy must not repeat: ids, names, roles, labels, focus, card and drag markers. */
const STRIPPED =
  /^(id|name|for|title|tabindex|draggable|popover|contenteditable|autofocus|role|aria-.+|on.+|card-id|data-chlorofil-card|data-tree-id|data-dragging|data-motion-scope|data-layout-item|data-drop|data-exit-copy|data-inline-tile)$/;

function strip(el: Element): void {
  for (const attr of [...el.attributes])
    if (STRIPPED.test(attr.name)) el.removeAttribute(attr.name);
}

/** A `div` standing for `el`, with its classes and inline style. */
function standIn(el: Element, doc: Document): HTMLElement {
  const box = doc.createElement("div");
  const cls = el.getAttribute("class");
  const style = el.getAttribute("style");
  if (cls) box.setAttribute("class", cls);
  if (style) box.setAttribute("style", style);
  return box;
}

/**
 * The inert copy of `node` (none for what a copy leaves out; a slot gives its assigned nodes):
 * attributes in `STRIPPED` dropped, custom elements and open shadow trees copied flat (a `div`
 * with the element's classes holding its shadow content), frames and media as empty boxes.
 */
export function inertCopy(node: Node, doc: Document): Node[] {
  if (node.nodeType === Node.TEXT_NODE) return [node.cloneNode()];
  if (!(node instanceof Element)) return [];
  const tag = node.localName;
  if (DROPPED_TAGS.has(tag)) return [];
  if (node instanceof HTMLSlotElement) {
    const assigned = node.assignedNodes({ flatten: true });
    const from = assigned.length > 0 ? assigned : [...node.childNodes];
    return from.flatMap((each) => inertCopy(each, doc));
  }
  if (node.namespaceURI !== HTML_NS) {
    const deep = node.cloneNode(true) as Element;
    strip(deep);
    for (const inner of deep.querySelectorAll("*")) strip(inner);
    return [deep];
  }
  if (BOXED_TAGS.has(tag)) {
    const box = standIn(node, doc);
    const rect = node.getBoundingClientRect();
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
    return [box];
  }
  const custom = tag.includes("-");
  const copy = custom ? standIn(node, doc) : (node.cloneNode(false) as Element);
  if (custom && copy instanceof HTMLElement) copy.style.display = getComputedStyle(node).display;
  strip(copy);
  const from = node.shadowRoot ?? node;
  for (const child of from.childNodes) copy.append(...inertCopy(child, doc));
  return [copy];
}
