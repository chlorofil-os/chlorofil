import { isApplePlatform } from "@/core/browser/keys";

/** The root font size in px (1rem), 16 if it cannot be read. */
export function remPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/** Keyboard focus is nowhere (on `<body>` or no element), e.g. after its control was removed. */
export function nothingFocused(): boolean {
  return !document.activeElement || document.activeElement === document.body;
}

/** An element that can take keyboard focus back later (HTML or SVG). */
export type FocusTarget = Element & HTMLOrSVGElement;

/** The focused element as a `FocusTarget`, or null. */
export function activeFocusTarget(): FocusTarget | null {
  const el = document.activeElement;
  return el instanceof HTMLElement || el instanceof SVGElement ? el : null;
}

/** A Ctrl/Cmd chord's key hint: "⌘K" on Apple platforms, else "Ctrl K" (spec 05-shell §2.3). */
export function modKeyHint(key: string): string {
  return isApplePlatform() ? `⌘${key}` : `Ctrl ${key}`;
}

/**
 * A Ctrl/Cmd chord's `aria-keyshortcuts`: "Meta+K" on Apple platforms, else "Control+K" — only
 * the chord the key controller accepts on this platform (spec 05-shell §2.6).
 */
export function modKeyShortcut(key: string): string {
  return `${isApplePlatform() ? "Meta" : "Control"}+${key}`;
}

/** Marks an element whose subtree keeps the browser's context menu (the breadcrumb). */
export const NATIVE_MENU_ATTR = "data-native-menu";

/**
 * Where the browser's own context menu stays (spec 05-shell §3): text fields, editable text and the
 * breadcrumb. Elsewhere on a tile, the title bar or a panel row the card menu replaces it.
 */
export function keepsNativeContextMenu(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      `input, textarea, select, [contenteditable]:not([contenteditable="false"]), [${NATIVE_MENU_ATTR}]`,
    ) !== null
  );
}

/** Shift+F10 or the ContextMenu key: the keyboard's context-menu request (spec 05-shell §3). */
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
