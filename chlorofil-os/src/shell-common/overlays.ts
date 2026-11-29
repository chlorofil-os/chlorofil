/**
 * Placement and exit motion of the shells' overlays (decision 184, spec 05-shell §3, DS §1.7):
 * menus anchored to their opener by CSS anchor positioning or placed at the pointer, and the exit
 * copy every menu, dialog and the overlay navigation panel leaves behind when it closes. The
 * overlay itself goes at once (focus, inertness and the accessibility tree change with it); a
 * non-interactive copy of it, without ids, roles or data attributes, fades out to the overlay's
 * `data-closing` values and removes itself. Both shells call these on their own DOM.
 */

import { motionAllowed, motionMs } from "./motion";

/** Marks an exit copy, so checks for open overlays can skip it. */
export const EXIT_COPY_ATTR = "data-exit-copy";

/** px kept free at the viewport's edges by a menu placed at the pointer (spec 05-shell §3). */
const EDGE = 8;

/**
 * The longest exit (150ms) plus a margin, before the motion scale (decision 207), for a copy whose
 * `transitionend` never comes.
 */
const EXIT_MS = 250;

let anchors = 0;
const copies = new Set<HTMLElement>();

/**
 * Moves focus to the menu item under a pointer move (spec 05-shell §3): focus is a menu's one
 * highlight, so a hovered item and a keyboard-focused one never light together. A pointer move,
 * not an enter, so a scroll under a resting pointer does not take the focus.
 */
export function focusMenuItemAt(target: EventTarget | null): void {
  const item = target instanceof Element ? target.closest<HTMLElement>("[data-menu-item]") : null;
  if (item && !item.matches(":focus")) item.focus({ preventScroll: true });
}

/**
 * The open modal `<dialog>` holding `el`, if any. A popup under `el` joins it: a modal dialog makes
 * the rest of its document inert, so a menu outside it (a view's `ctx.pick` in the Settings
 * dialog) shows but takes no pointer or focus.
 */
export function modalOf(el: Element): HTMLDialogElement | null {
  const dialog = el.closest("dialog");
  return dialog?.matches(":modal") ? dialog : null;
}

/**
 * Keeps the manual popover `el` (the toast stack, spec 05-shell §5, decision 196) shown and usable
 * while a modal `<dialog>` in `root` is open: it moves into the newest open modal dialog (the rest
 * of the document is inert) and back to the parent it had before when the last one closes, and
 * shows again above it in the top layer after every move. Nothing takes focus: inside a dialog a
 * pointer press on the stack keeps focus where it is, so a toast that closes on its click does not
 * drop focus out of the dialog. Returns the function that stops watching.
 */
export function joinModals(el: HTMLElement, root: Document | ShadowRoot): () => void {
  let home: ParentNode | null = null;
  let inside: HTMLDialogElement | null = null;
  let modals: HTMLDialogElement[] = [];
  const sync = () => {
    if (el.parentNode !== inside) {
      inside = null;
      if (el.parentNode) home = el.parentNode;
    }
    const open = [...root.querySelectorAll("dialog")].filter((d) => d.matches(":modal"));
    modals = [
      ...modals.filter((d) => open.includes(d)),
      ...open.filter((d) => !modals.includes(d)),
    ];
    const top = modals.at(-1) ?? null;
    if (top && el.parentNode !== top) {
      top.append(el);
      inside = top;
    } else if (!top && inside) {
      inside = null;
      home?.append(el);
    }
    if (el.isConnected && !el.matches(":popover-open")) el.showPopover();
  };
  const keepFocus = (event: MouseEvent) => {
    if (inside) event.preventDefault();
  };
  el.addEventListener("mousedown", keepFocus);
  const observer = new MutationObserver(sync);
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["open"],
  });
  sync();
  return () => {
    observer.disconnect();
    el.removeEventListener("mousedown", keepFocus);
  };
}

/**
 * Anchors the popover `popup` to `opener` (decision 184): a fresh anchor name on the opener, the
 * popup's `position-anchor` naming it; the popup's classes (`menuAnchored`) place it. Returns the
 * function that takes the name off the opener again. Both live in one tree (the document or one
 * shadow root), as anchor names are tree-scoped.
 */
export function anchorMenu(popup: HTMLElement, opener: HTMLElement): () => void {
  anchors += 1;
  const name = `--chlorofil-menu-${anchors}`;
  opener.style.setProperty("anchor-name", name);
  popup.style.setProperty("position-anchor", name);
  return () => {
    if (opener.style.getPropertyValue("anchor-name") === name) {
      opener.style.removeProperty("anchor-name");
    }
  };
}

/**
 * Places the shown popover `popup` at a pointer position (a context menu, spec 05-shell §3): its
 * top-left corner there, flipped to the other side when it would cross the viewport's edge, then
 * clamped `EDGE` px inside it. Measured before transforms (`offsetWidth`), so the entry scale does
 * not shrink it.
 */
export function placeAtPoint(popup: HTMLElement, at: { readonly x: number; readonly y: number }) {
  const width = popup.offsetWidth;
  const height = popup.offsetHeight;
  const maxLeft = window.innerWidth - EDGE - width;
  const maxTop = window.innerHeight - EDGE - height;
  const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max));
  popup.style.top = `${clamp(at.y > maxTop ? at.y - height : at.y, maxTop)}px`;
  popup.style.left = `${clamp(at.x > maxLeft ? at.x - width : at.x, maxLeft)}px`;
}

/**
 * Places the shown popover `popup` centred under `rect` (a tooltip whose element is in another
 * tree, so it cannot be anchored by name): 4px below, above when it would cross the viewport's
 * bottom, clamped `EDGE` px inside it.
 */
export function placeUnder(popup: HTMLElement, rect: DOMRectReadOnly): void {
  const width = popup.offsetWidth;
  const height = popup.offsetHeight;
  const below = rect.bottom + 4;
  const top = below + height > window.innerHeight - EDGE ? rect.top - 4 - height : below;
  const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max));
  popup.style.top = `${clamp(top, window.innerHeight - EDGE - height)}px`;
  popup.style.left = `${clamp(rect.left + rect.width / 2 - width / 2, window.innerWidth - EDGE - width)}px`;
}

/** Ids, roles, names and data attributes a copy must not repeat. */
function scrub(el: Element): void {
  for (const attr of [...el.attributes]) {
    const name = attr.name;
    if (
      name === "id" ||
      name === "role" ||
      name === "name" ||
      name === "for" ||
      name === "title" ||
      name === "tabindex" ||
      name.startsWith("data-") ||
      /^aria-(label|labelledby|describedby|description|controls|keyshortcuts)$/.test(name)
    ) {
      el.removeAttribute(name);
    }
  }
}

/** Utilities a copy must not carry: its entry and its anchored placement. */
const DROPPED = /@starting-style|position-/;

/**
 * Clones `node` statically so light-DOM custom elements do not run lifecycle hooks inside an exit
 * copy.
 */
function cloneStatic(node: Node): Node {
  if (!(node instanceof Element)) return node.cloneNode(true);
  let copy: Element;
  if (node.tagName.includes("-") && !node.shadowRoot) {
    copy = document.createElement("div");
    if (node.className) copy.className = node.className;
    if (node instanceof HTMLElement && node.style.cssText) {
      (copy as HTMLElement).style.cssText = node.style.cssText;
    }
  } else {
    copy = node.cloneNode(false) as Element;
    scrub(copy);
  }
  for (const child of node.childNodes) copy.append(cloneStatic(child));
  return copy;
}

/**
 * Takes the exit copy of the overlay `el` while it is still shown (decision 184): returns the
 * function that shows the copy where `el` was and fades it out, or null when there is nothing to
 * play (motion not allowed for `el`: reduced, or the motion scale 0, decision 207; `el` not
 * shown). `topLayer` puts the copy in the top layer (a manual popover: menus and dialogs, with the
 * dialog's backdrop); else it sits beside `el` (the overlay panel). Call the result once `el` has
 * closed; the copy never takes focus or pointer input.
 */
export function captureExit(el: HTMLElement, topLayer: boolean): (() => void) | null {
  if (!el.isConnected || !motionAllowed(el)) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const parent = el.parentNode;
  if (!parent) return null;
  const topLayerHost = topLayer
    ? ((el.parentElement ? modalOf(el.parentElement) : null) ?? document.body)
    : null;
  const copy = document.createElement("div");
  copy.className = el.className
    .split(/\s+/)
    .filter((c) => c && !DROPPED.test(c))
    .join(" ");
  for (const child of el.childNodes) copy.append(cloneStatic(child));
  const padding = getComputedStyle(el).padding;
  const scrollTop = el.scrollTop;
  copy.setAttribute(EXIT_COPY_ATTR, "");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  const style = copy.style;
  style.position = "fixed";
  style.inset = "auto";
  style.top = `${rect.top}px`;
  style.left = `${rect.left}px`;
  style.width = `${rect.width}px`;
  style.height = `${rect.height}px`;
  style.maxWidth = "none";
  style.maxHeight = "none";
  style.margin = "0";
  style.padding = padding;
  style.boxSizing = "border-box";
  style.pointerEvents = "none";
  style.overflow = "hidden";
  return () => {
    const host = parent.isConnected ? parent : topLayerHost;
    if (!host?.isConnected) return;
    if (topLayer) copy.popover = "manual";
    host.appendChild(copy);
    if (topLayer) copy.showPopover();
    copy.scrollTop = scrollTop;
    copies.add(copy);
    void copy.getBoundingClientRect();
    copy.setAttribute("data-closing", "");
    const done = () => {
      clearTimeout(timer);
      copy.remove();
      copies.delete(copy);
    };
    const timer = setTimeout(done, motionMs(EXIT_MS, copy));
    copy.addEventListener("transitionend", (event) => {
      if (event.target === copy) done();
    });
  };
}

/**
 * Removes every exit copy still fading out: a menu or dialog opening calls it, so a fast reopen
 * never shows the old copy beside the new overlay.
 */
export function finishExits(): void {
  for (const copy of copies) copy.remove();
  copies.clear();
}
