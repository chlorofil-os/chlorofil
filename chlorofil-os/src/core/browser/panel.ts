/**
 * Browser side of the navigation panel (spec 05-shell §2.3): the 1024px breakpoint that picks
 * docked or overlay in `classic`, and the hover peek. Each function attaches listeners and returns
 * a disposer; the state lives in core/panel.ts.
 */
import type { PanelState } from "../panel";

const WIDE = "(min-width: 1024px)";
/** A mouse that can hover (spec 05-shell §2.3): never touch or pen. */
const FINE_HOVER = "(hover: hover) and (pointer: fine)";

const EDGE_PX = 8;
const PEEK_DELAY_MS = 300;
const HIDE_DELAY_MS = 400;

/** The viewport is ≥ 1024px wide now; true without one (a server render). */
export function isWideViewport(): boolean {
  return typeof matchMedia !== "function" || matchMedia(WIDE).matches;
}

/** Keeps `panel.setWide` in step with the viewport. */
export function connectPanelViewport(panel: PanelState): () => void {
  const query = matchMedia(WIDE);
  const onChange = () => panel.setWide(query.matches);
  onChange();
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export interface HoverPeekOptions {
  /**
   * The pointer is over the panel (or something it opened, such as a menu); `target` is the
   * innermost element, inside a shadow root too.
   */
  readonly isInside: (target: Element) => boolean;
  /** Keyboard focus is inside the panel: a peek stays while it is. */
  readonly hasFocus: () => boolean;
  /** A drag, menu or dialog is active: no peek starts. */
  readonly blocked: () => boolean;
}

/**
 * Hover peek (spec 05-shell §2.3): a mouse resting within 8px of the viewport's left edge for 300ms
 * shows the closed panel; it hides 400ms after the pointer leaves it unless focus is inside. Never
 * moves focus, never writes `ui.panelVisible`, never runs for touch or pen input.
 */
export function createHoverPeek(panel: PanelState, options: HoverPeekOptions): () => void {
  const fine = matchMedia(FINE_HOVER);
  let showTimer: ReturnType<typeof setTimeout> | undefined;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  const cancelShow = () => {
    clearTimeout(showTimer);
    showTimer = undefined;
  };
  const cancelHide = () => {
    clearTimeout(hideTimer);
    hideTimer = undefined;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || !fine.matches) return;
    const atEdge = event.clientX <= EDGE_PX;
    const view = panel.get();
    if (view.peek) {
      const target = event.composedPath()[0];
      if (atEdge || (target instanceof Element && options.isInside(target))) {
        cancelHide();
      } else {
        hideTimer ??= setTimeout(() => {
          hideTimer = undefined;
          if (!options.hasFocus()) panel.endPeek();
        }, HIDE_DELAY_MS);
      }
      return;
    }
    if (!atEdge || view.visible) {
      cancelShow();
      return;
    }
    showTimer ??= setTimeout(() => {
      showTimer = undefined;
      if (!options.blocked()) panel.startPeek();
    }, PEEK_DELAY_MS);
  };

  document.addEventListener("pointermove", onPointerMove);
  return () => {
    document.removeEventListener("pointermove", onPointerMove);
    cancelShow();
    cancelHide();
  };
}
