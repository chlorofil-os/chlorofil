/**
 * DOM building for the Web Components shell (spec 09-architecture §5): elements with attributes and
 * children, icons, and the shell's icon buttons, marked up with the same Tailwind utilities as the
 * React shell (spec 05-shell §9). The shell bundles no icon library: `{ name }` icons come from the
 * host's `iconResolver` (SVG markup), `{ svg }` icons are drawn sanitised; a name the host does not
 * resolve shows a text glyph.
 */
import { type IconRef, TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import {
  iconButton as iconButtonClass,
  iconButtonPad,
  summaryBadge,
  summaryBadgeTone,
} from "./classes";
import { sanitizeSvg, SVG_NS } from "./svg";
import type { badgeOf } from "./typeEntries";

/** The host's icon source (spec 09-architecture §5): SVG markup for a lucide-style name, or "". */
export type IconResolver = (name: string) => string;

type AttrValue = string | number | boolean | null | undefined;

/** Attributes by name: `true` = present and empty; `false`, null and undefined = absent. */
export type Attrs = Readonly<Record<string, AttrValue>>;

/** An element's child for `h` and `refill`: falsy-ish values are skipped. */
export type Child = Node | string | null | undefined | false;

export function setAttrs(el: Element, attrs: Attrs): void {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) el.removeAttribute(name);
    else el.setAttribute(name, value === true ? "" : String(value));
  }
}

/** Sets each CSS property of `style` on `el`. */
export function setStyle(el: HTMLElement, style: Readonly<Record<string, string>>): void {
  for (const [name, value] of Object.entries(style)) el.style.setProperty(name, value);
}

/** A new element with `attrs` and `children` (strings become text). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  setAttrs(el, attrs);
  refill(el, ...children);
  return el;
}

/** Replaces `el`'s children with `children` (strings become text), keeping `el` itself. */
export function refill(el: Element, ...children: Child[]): void {
  el.replaceChildren(
    ...children.filter(
      (child): child is Node | string => child !== null && child !== undefined && child !== false,
    ),
  );
}

/** A `select` of `options` with `value` chosen; `onChange` gets the user's choice. */
export function selectOf<V extends string>(
  attrs: Attrs,
  options: readonly { readonly value: V; readonly label: string }[],
  value: string,
  onChange?: (value: V) => void,
): HTMLSelectElement {
  const select = h(
    "select",
    attrs,
    ...options.map((o) => h("option", { value: o.value }, o.label)),
  );
  select.value = value;
  select.addEventListener("change", () => {
    const chosen = options.find((o) => o.value === select.value);
    if (chosen) onChange?.(chosen.value);
  });
  return select;
}

/** An element that is in the tree only while it shows (`placed`). */
export interface Placed {
  /** What stands in the element's place now: append it where the element goes. */
  readonly node: () => ChildNode;
  /** Puts the element in its place, or takes it out of the tree. */
  readonly show: (shown: boolean) => void;
}

/**
 * `el` as a part a toolbar, section or bar leaves out while there is nothing to show, as the
 * framework shells do (a hidden one is still found by its role); a comment keeps its place. Not
 * shown at first.
 */
export function placed(el: Element): Placed {
  const mark = document.createComment("");
  let at: ChildNode = mark;
  return {
    node: () => at,
    show: (shown) => {
      const next = shown ? el : mark;
      if (next === at) return;
      at.replaceWith(next);
      at = next;
    },
  };
}

/** The focused element inside `root`, in its own tree, or null. */
export function focusedIn(root: HTMLElement): HTMLElement | null {
  const { activeElement } = root.getRootNode() as Document | ShadowRoot;
  return activeElement instanceof HTMLElement && root.contains(activeElement)
    ? activeElement
    : null;
}

/** Moves `elements` into `parent` in order, touching only those out of place; the rest goes. */
export function place(parent: Element, elements: readonly Element[]): void {
  let at: ChildNode | null = parent.firstChild;
  for (const element of elements) {
    if (element === at) at = at.nextSibling;
    else parent.insertBefore(element, at);
  }
  while (at) {
    const next: ChildNode | null = at.nextSibling;
    at.remove();
    at = next;
  }
}

/** Names a control over redraws that make it again (`keepFocus`). */
export const FOCUS_KEY_ATTR = "data-focus-key";

/**
 * Runs `draw`, which replaces elements in `root`, and gives keyboard focus back to the control that
 * had it: itself when it is still there, else the new one with its `FOCUS_KEY_ATTR`.
 */
export function keepFocus(root: HTMLElement, draw: () => void): void {
  const before = focusedIn(root);
  draw();
  if (!before || focusedIn(root)) return;
  const key = before.getAttribute(FOCUS_KEY_ATTR);
  const next = root.contains(before)
    ? before
    : key === null
      ? null
      : root.querySelector<HTMLElement>(`[${FOCUS_KEY_ATTR}="${CSS.escape(key)}"]`);
  next?.focus({ preventScroll: true });
}

/** Glyphs for the names the shell draws itself, when the host resolves none. */
const GLYPHS: Readonly<Record<string, string>> = {
  "panel-left-open": "☰",
  "panel-left-close": "☰",
  "chevron-right": "›",
  "chevron-down": "⌄",
  plus: "+",
  "maximize-2": "⤢",
  "minimize-2": "⤡",
  ellipsis: "⋯",
  "layout-grid": "▦",
  folder: "▭",
  "sticky-note": "✎",
  "file-question": "?",
  x: "×",
  "arrow-up": "↑",
  "arrow-down": "↓",
  bell: "✉",
  "ellipsis-vertical": "⋮",
  "share-2": "⇪",
  check: "✓",
  copy: "⧉",
  search: "⌕",
  "panel-bottom": "▭",
  "panel-bottom-close": "⇩",
  "panel-right": "▯",
  "panel-right-close": "⇥",
  "square-terminal": ">",
  moon: "☾",
  sun: "☀",
  download: "⤓",
  upload: "⤒",
  "file-text": "≡",
  history: "↺",
  keyboard: "⌨",
  bug: "⚙",
  "layout-template": "▤",
  settings: "⚙",
  "shield-check": "✓",
  sparkles: "✦",
  "bell-ring": "✉",
  "trash-2": "⌫",
  "refresh-cw": "↻",
  "cloud-off": "☁",
  "triangle-alert": "⚠",
};

/** The lucide frame every drawn icon gets: 24×24, stroked in the current colour. */
const SVG_FRAME: Attrs = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": 2,
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
};

/**
 * The icon `ref` at `px`, decorative (`aria-hidden`): sanitised inline SVG (a whole `<svg>` or
 * just its shapes, as the built-ins' icon sets hold them), the host's markup for a name, or the
 * name's glyph.
 */
export function iconElement(
  ref: IconRef,
  resolver: IconResolver | undefined,
  px: number,
  className = "",
): Element {
  const size = { width: px, height: px, "aria-hidden": "true", class: cn("shrink-0", className) };
  if ("svg" in ref) {
    const svg = document.createElementNS(SVG_NS, "svg");
    setAttrs(svg, { ...SVG_FRAME, ...size });
    const markup = ref.svg.trimStart().startsWith("<svg")
      ? ref.svg
      : `<svg xmlns="${SVG_NS}">${ref.svg}</svg>`;
    svg.innerHTML = sanitizeSvg(markup);
    return svg;
  }
  const markup = resolver?.(ref.name) ?? "";
  if (markup) {
    const template = document.createElement("template");
    template.innerHTML = markup.trim();
    const svg = template.content.firstElementChild;
    if (svg instanceof SVGSVGElement) {
      setAttrs(svg, { ...size, class: cn(svg.getAttribute("class"), size.class) });
      return svg;
    }
  }
  const glyph = h(
    "span",
    { ...size, class: cn("inline-flex items-center justify-center leading-none", className) },
    GLYPHS[ref.name] ?? "•",
  );
  glyph.style.width = glyph.style.height = `${px}px`;
  return glyph;
}

/** Icon button sizes, as the React shell's `IconButton`. */
type ButtonSize = "xs" | "sm";

interface IconButtonSpec {
  /**
   * A name the host's `iconResolver` draws, or an icon (`{ svg }` drawn inline, framework-free
   * built-ins).
   */
  readonly icon: string | IconRef;
  readonly label: string;
  readonly size?: ButtonSize;
  readonly className?: string;
  readonly attrs?: Attrs;
  readonly onClick: () => void;
}

/**
 * A shell icon button (spec 05-shell §4.1); `setReason` disables it with its reason (decision 67a).
 */
export interface IconButtonHandle {
  readonly element: HTMLButtonElement;
  readonly setReason: (reason: string | null) => void;
  readonly setLabel: (label: string, icon?: string) => void;
}

/**
 * Disabled is `aria-disabled` with the reason in the tooltip and `aria-description`: the button
 * stays in the tab order and does nothing (decision 67). The tooltip is the shell's themed one
 * (`data-chlorofil-tip`, spec 05-shell §6.4), not a native `title`.
 */
export function iconButton(
  spec: IconButtonSpec,
  resolver: IconResolver | undefined,
): IconButtonHandle {
  const size = spec.size ?? "sm";
  const element = h("button", {
    type: "button",
    class: cn(iconButtonClass, iconButtonPad[size], spec.className),
    ...spec.attrs,
  });
  let label = spec.label;
  let reason: string | null = null;
  const draw = (icon: string | IconRef) =>
    element.replaceChildren(
      iconElement(typeof icon === "string" ? { name: icon } : icon, resolver, 16),
    );
  const describe = () =>
    setAttrs(element, {
      "aria-label": label,
      [TIP_ATTR]: reason ? `${label}: ${reason}` : label,
      "aria-description": reason,
      "aria-disabled": reason ? "true" : null,
    });
  draw(spec.icon);
  describe();
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    if (reason === null) spec.onClick();
  });
  return {
    element,
    setReason: (next) => {
      if (next === reason) return;
      reason = next;
      describe();
    },
    setLabel: (next, icon) => {
      label = next;
      if (icon) draw(icon);
      describe();
    },
  };
}

/** Draws the icon `ref` in `slot`, unless it already shows it. */
export function showIcon(
  slot: HTMLElement,
  ref: IconRef,
  resolver: IconResolver | undefined,
  px: number,
  className = "",
): void {
  const key = JSON.stringify(ref);
  if (slot.dataset["icon"] === key) return;
  slot.dataset["icon"] = key;
  slot.replaceChildren(iconElement(ref, resolver, px, className));
}

/** A summary badge (spec 05-shell §4.11), or null without one. */
export function summaryBadgeElement(
  badge: ReturnType<typeof badgeOf>,
  className = "",
): HTMLElement | null {
  return badge
    ? h(
        "span",
        {
          "data-summary-badge": "",
          title: badge.text,
          class: cn(summaryBadge, summaryBadgeTone[badge.tone], className),
        },
        badge.text,
      )
    : null;
}

/** Vertical rule between groups of shell controls in a bar. */
export function barSeparator(): HTMLSpanElement {
  return h("span", { "aria-hidden": "true", class: "h-5 w-px shrink-0 bg-border" });
}

/** Divider between toolbar groups (spec 05-shell §4.1). */
export function toolbarDivider(compact: boolean): HTMLSpanElement {
  return h("span", {
    "aria-hidden": "true",
    class: cn("h-4 w-px bg-border", compact ? "mx-0.5" : "mx-1"),
  });
}

/**
 * Keeps the children of `parent` in the order of `keys`: reuses the element made for a key,
 * makes one for a new key, removes those whose key is gone. Elements are moved only when out of
 * place, so focus inside an unmoved one stays; one moved keeps it too where the browser has the
 * atomic `moveBefore`.
 */
export function reconcile<E extends Element>(
  parent: Element,
  keys: readonly string[],
  made: Map<string, E>,
  make: (key: string) => E,
  removed?: (element: E) => void,
): void {
  const wanted = new Set(keys);
  for (const [key, element] of made) {
    if (wanted.has(key)) continue;
    made.delete(key);
    element.remove();
    removed?.(element);
  }
  let at: ChildNode | null = parent.firstChild;
  for (const key of keys) {
    let element = made.get(key);
    if (!element) {
      element = make(key);
      made.set(key, element);
    }
    if (element === at) at = at.nextSibling;
    else moveInto(parent, element, at);
  }
}

/** Puts `element` in `parent` before `at`: atomically when it only changes place there. */
function moveInto(parent: Element, element: Element, at: ChildNode | null): void {
  const move: unknown = Reflect.get(parent, "moveBefore");
  if (typeof move === "function" && parent.isConnected && element.parentNode === parent) {
    move.call(parent, element, at);
  } else parent.insertBefore(element, at);
}
