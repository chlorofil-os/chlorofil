/**
 * The shells' themed tooltip layer (spec 05-shell §6.4, decision 195), framework-free: one per
 * page, for every element with `data-chlorofil-tip` (`TIP_ATTR`) in the document or any open
 * shadow root — shell chrome and card views of any framework alike. Hover shows it after
 * `SHOW_MS` (at once while another just closed), keyboard focus at once; leaving, blur, a pointer
 * press, Escape, a scroll or a wheel hides it, and a press or Escape keeps it hidden on that
 * element until another is hovered or focused. Hover follows `pointermove` and keyboard focus
 * `keyup` (both composed, without a `relatedTarget`), since `pointerover` and `focusin` between two
 * elements of one shadow tree never reach the document. It is a manual popover with
 * `role="tooltip"`, anchored under its element (`anchorMenu`) when both are in one tree, else
 * placed under it by coordinates (`placeUnder`); in one tree the element's `aria-describedby` names
 * it while shown, unless the text is already the element's `aria-label`. An element whose menu is
 * open (`aria-expanded="true"`) shows none. Both shells install it.
 */
import { TIP_ATTR } from "@/core";
import { tooltipAnchored, tooltipPopup } from "./classes";
import { anchorMenu, placeUnder } from "./overlays";

/** Hover delay before a tooltip shows. */
const SHOW_MS = 500;

/** A tooltip closed this recently: the next hover shows at once. */
const WARM_MS = 300;

/** The tooltip element's id, for `aria-describedby`. */
export const TOOLTIP_ID = "chlorofil-tooltip";

/** Where the layer draws its tooltip. */
export interface TooltipHost {
  /** For an element in no styled tree of its own: inside the shell's styles. */
  readonly host: Element;
  /** Whether a shadow root carries the shell's styles, so a tooltip can join it (anchored). */
  readonly styled?: (root: ShadowRoot) => boolean;
}

let installed: { hosts: TooltipHost[]; stop: () => void } | null = null;

/**
 * Installs the page's tooltip layer, or adds `options` as one more host of the installed one (the
 * earliest host still in the document draws). Returns the function that removes the host; the
 * last one removes the layer.
 */
export function installTooltips(options: TooltipHost): () => void {
  const entry = { ...options };
  if (installed) {
    installed.hosts.push(entry);
  } else {
    const hosts = [entry];
    installed = { hosts, stop: createLayer(() => hosts.find((h) => h.host.isConnected)) };
  }
  let given = false;
  return () => {
    if (given || !installed) return;
    given = true;
    const { hosts } = installed;
    hosts.splice(hosts.indexOf(entry), 1);
    if (hosts.length > 0) return;
    installed.stop();
    installed = null;
  };
}

/** The nearest element on `path` with a tooltip; null at one with an empty value. */
function tipTarget(path: readonly EventTarget[]): HTMLElement | null {
  for (const node of path) {
    if (!(node instanceof HTMLElement) || !node.hasAttribute(TIP_ATTR)) continue;
    return textOf(node) ? node : null;
  }
  return null;
}

/** The focused element and its ancestors, through open shadow roots to the document. */
function focusPath(): EventTarget[] {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  const path: EventTarget[] = [];
  let node: Node | null = active;
  while (node) {
    path.push(node);
    node = node instanceof ShadowRoot ? node.host : node.parentNode;
  }
  return path;
}

function textOf(el: Element): string {
  return (el.getAttribute(TIP_ATTR) ?? "").trim();
}

function describe(el: Element, on: boolean): void {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  const rest = ids.filter((id) => id !== TOOLTIP_ID);
  const next = on ? [...rest, TOOLTIP_ID] : rest;
  if (next.length > 0) el.setAttribute("aria-describedby", next.join(" "));
  else el.removeAttribute("aria-describedby");
}

/**
 * The layer's listeners on the document, drawing in `current()`'s host; returns the function that
 * removes them.
 */
function createLayer(current: () => TooltipHost | undefined): () => void {
  const doc = document;
  let target: HTMLElement | null = null;
  let tip: HTMLElement | null = null;
  let described = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let release = (): void => undefined;
  let hiddenAt = -Infinity;
  let pointer = false;
  let dismissed: HTMLElement | null = null;
  let escaped = false;
  const observer = new MutationObserver(() => {
    if (!target || !tip) return;
    const text = textOf(target);
    if (text) tip.textContent = text;
    else hide();
  });

  const hide = () => {
    clearTimeout(timer);
    observer.disconnect();
    if (tip) {
      if (target && described) describe(target, false);
      release();
      release = () => undefined;
      if (tip.matches(":popover-open")) tip.hidePopover();
      tip.remove();
      tip = null;
      hiddenAt = performance.now();
    }
    described = false;
    target = null;
  };

  const show = (el: HTMLElement) => {
    const text = textOf(el);
    const layer = current();
    if (!text || !layer || !el.isConnected || target !== el) return;
    const { host, styled = () => false } = layer;
    const root = el.getRootNode();
    const tree =
      root === host.getRootNode() ? host : root instanceof ShadowRoot && styled(root) ? root : null;
    const anchored = tree !== null && !el.style.getPropertyValue("anchor-name");
    const made = doc.createElement("div");
    made.id = TOOLTIP_ID;
    made.setAttribute("role", "tooltip");
    made.popover = "manual";
    made.className = anchored ? `${tooltipPopup} ${tooltipAnchored}` : tooltipPopup;
    made.textContent = text;
    (anchored ? tree : host).append(made);
    made.showPopover();
    tip = made;
    if (anchored) {
      release = anchorMenu(made, el);
      described = text !== el.getAttribute("aria-label");
      if (described) describe(el, true);
    } else {
      placeUnder(made, el.getBoundingClientRect());
    }
    observer.observe(el, { attributes: true, attributeFilter: [TIP_ATTR] });
  };

  const begin = (el: HTMLElement | null, delay: number) => {
    if (el === target) return;
    if (el !== dismissed) dismissed = null;
    hide();
    if (!el || el === dismissed || el.getAttribute("aria-expanded") === "true") return;
    target = el;
    if (delay === 0 || performance.now() - hiddenAt < WARM_MS) show(el);
    else timer = setTimeout(() => show(el), delay);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    begin(tipTarget(event.composedPath()), SHOW_MS);
  };
  const onPointerOut = (event: PointerEvent) => {
    if (event.relatedTarget === null) hide();
  };
  const onPointerDown = (event: PointerEvent) => {
    pointer = true;
    dismissed = target ?? tipTarget(event.composedPath());
    hide();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    pointer = false;
    escaped = event.key === "Escape";
    if (!escaped) return;
    dismissed = target;
    hide();
  };
  const onKeyUp = () => {
    if (!pointer && !escaped) begin(tipTarget(focusPath()), 0);
  };
  const onFocusIn = (event: FocusEvent) => {
    if (!pointer && !escaped) begin(tipTarget(event.composedPath()), 0);
  };
  const onFocusOut = (event: FocusEvent) => {
    if (target && event.composedPath().includes(target)) hide();
  };
  const listeners: readonly [string, EventListener][] = [
    ["pointermove", onPointerMove as EventListener],
    ["pointerout", onPointerOut as EventListener],
    ["pointerdown", onPointerDown as EventListener],
    ["keydown", onKeyDown as EventListener],
    ["keyup", onKeyUp],
    ["focusin", onFocusIn as EventListener],
    ["focusout", onFocusOut as EventListener],
    ["scroll", hide],
    ["wheel", hide],
  ];
  for (const [type, listener] of listeners) {
    doc.addEventListener(type, listener, { capture: true, passive: true });
  }
  doc.defaultView?.addEventListener("blur", hide);
  return () => {
    hide();
    for (const [type, listener] of listeners) {
      doc.removeEventListener(type, listener, { capture: true });
    }
    doc.defaultView?.removeEventListener("blur", hide);
  };
}
