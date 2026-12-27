/**
 * The long-press of the navigation panel's rows (spec 05-shell §2.3, §3): one controller
 * (menuController.ts `createLongPress`) for a whole tree, listening on the tree's element, for the
 * shells whose rows carry their card-menu entry points themselves.
 */
import type { CardId } from "@/core";
import { createLongPress, type PressPoint } from "./menuController";

/**
 * Calls `open` with the row (`data-tree-id`) a touch or pen holds in `tree`; the click after it
 * and the press's own `contextmenu` are swallowed. Returns the function that removes it.
 */
export function treeLongPress(
  tree: HTMLElement,
  open: (row: HTMLElement, id: CardId, at: PressPoint) => void,
): () => void {
  let row: HTMLElement | null = null;
  const press = createLongPress({
    onLongPress: (at) => {
      const id = row?.getAttribute("data-tree-id");
      if (row?.isConnected && id) open(row, id, at);
    },
  });
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const listeners = new AbortController();
  const { signal } = listeners;
  tree.addEventListener(
    "pointerdown",
    (event) => {
      const { target, pointerId, pointerType, clientX: x, clientY: y } = event;
      row = target instanceof Element ? target.closest<HTMLElement>("[data-tree-id]") : null;
      press.down({ pointerId, pointerType, x, y }, event);
    },
    { signal },
  );
  tree.addEventListener(
    "pointermove",
    (event) => press.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY }),
    { signal },
  );
  tree.addEventListener("pointerup", press.end, { signal });
  tree.addEventListener("pointercancel", press.end, { signal });
  tree.addEventListener(
    "click",
    (event) => {
      if (press.click()) swallow(event);
    },
    { signal, capture: true },
  );
  tree.addEventListener(
    "contextmenu",
    (event) => {
      if (press.contextMenu()) swallow(event);
    },
    { signal, capture: true },
  );
  return () => {
    press.end();
    listeners.abort();
  };
}
