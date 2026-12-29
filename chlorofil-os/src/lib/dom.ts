import { isApplePlatform } from "@/core/browser/keys";

/** The root font size in px (1rem), 16 if it cannot be read. */
export function remPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/** A computed length in px; 0 for `normal` and the like. */
export const pxOf = (value: string | undefined): number => parseFloat(value ?? "") || 0;

/** In px: `el`'s client width less its inline padding. */
export function contentWidth(el: Element, style = getComputedStyle(el)): number {
  return el.clientWidth - pxOf(style.paddingLeft) - pxOf(style.paddingRight);
}

const hostOf = (el: Element): Element | null => {
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
};

export const parentAcross = (el: Element): Element | null => el.parentElement ?? hostOf(el);

/** The nearest of `el` and its ancestors, across shadow roots, that matches `selector`. */
export function closestAcross(el: Element, selector: string): HTMLElement | null {
  for (let at: Element | null = el; at; at = hostOf(at)) {
    const found = at.closest<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}

/** Through open shadow roots. */
export function* queryDeep(root: ParentNode, selector: string): Generator<Element> {
  yield* root.querySelectorAll(selector);
  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) yield* queryDeep(el.shadowRoot, selector);
  }
}

/** Returns the function that removes the listeners. */
export function listen(
  target: EventTarget,
  listeners: {
    readonly [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void;
  },
  options: AddEventListenerOptions = {},
): () => void {
  const entries = Object.entries(listeners) as [string, EventListener][];
  for (const [type, listener] of entries) target.addEventListener(type, listener, options);
  return () => {
    for (const [type, listener] of entries) target.removeEventListener(type, listener, options);
  };
}

/** On `<body>` or no element, e.g. after the focused control was removed. */
export function nothingFocused(): boolean {
  return !document.activeElement || document.activeElement === document.body;
}

/** An element that can take keyboard focus back later (HTML or SVG). */
export type FocusTarget = Element & HTMLOrSVGElement;

export function activeFocusTarget(): FocusTarget | null {
  const el = document.activeElement;
  return el instanceof HTMLElement || el instanceof SVGElement ? el : null;
}

/** "⌘K" on Apple platforms, else "Ctrl K". */
export function modKeyHint(key: string): string {
  return isApplePlatform() ? `⌘${key}` : `Ctrl ${key}`;
}

/** A chord's `aria-keyshortcuts`: only the one the key controller accepts on this platform. */
export function modKeyShortcut(key: string): string {
  return `${isApplePlatform() ? "Meta" : "Control"}+${key}`;
}

/** Marks an element whose subtree keeps the browser's context menu. */
export const NATIVE_MENU_ATTR = "data-native-menu";

/**
 * Where the browser's own context menu stays (spec 05-shell §3): text fields, editable text and the
 * breadcrumb. Elsewhere the card menu replaces it.
 */
export function keepsNativeContextMenu(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      `input, textarea, select, [contenteditable]:not([contenteditable="false"]), [${NATIVE_MENU_ATTR}]`,
    ) !== null
  );
}

/** The keyboard's context-menu request. */
export function isContextMenuKey(e: {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
}): boolean {
  if (e.key === "ContextMenu") return true;
  return e.key === "F10" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
}
