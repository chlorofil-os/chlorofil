/** The card-menu entry points of one element: right-click, keyboard and long-press. */
import type { CardId } from "@/core";
import { isContextMenuKey, keepsNativeContextMenu } from "@/lib/dom";
import type { CardActionsController } from "./cardActionsController";
import { createLongPress, type PressPoint, type PressPointer } from "./menuController";

/** The handlers of those entry points; a shell binds each to the event it is named after. */
export interface ContextMenuEvents {
  readonly contextmenu: (event: MouseEvent) => void;
  readonly keydown: (event: KeyboardEvent) => void;
  readonly pointerdown: (event: PointerEvent) => void;
  readonly pointermove: (event: PointerEvent) => void;
  readonly pointerup: () => void;
  readonly pointercancel: () => void;
  /** For `click` in the capture phase. */
  readonly clickCapture: (event: MouseEvent) => void;
}

const claim = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};

const pointerOf = (event: PointerEvent): PressPointer => ({
  pointerId: event.pointerId,
  pointerType: event.pointerType,
  x: event.clientX,
  y: event.clientY,
});

/**
 * Opens the menu of card `id()` from the element the handlers are bound to (spec 05-shell §3):
 * right-click (at the pointer), Shift+F10 or the ContextMenu key while it or a descendant has
 * focus, and long-press (the click after it is swallowed, its native `contextmenu` ignored). Text
 * fields and the breadcrumb keep the browser's menu. The element is the opener, where focus returns.
 */
export function cardMenuEvents(
  actions: Pick<CardActionsController<HTMLElement>, "openMenu">,
  id: () => CardId,
): ContextMenuEvents {
  let pressed: HTMLElement | null = null;
  const open = (opener: EventTarget | null, at?: PressPoint) => {
    if (opener instanceof HTMLElement)
      actions.openMenu({ cardId: id(), opener, trigger: "context", ...(at ? { at } : {}) });
  };
  const press = createLongPress({ onLongPress: (at) => open(pressed, at) });
  return {
    contextmenu: (event) => {
      if (press.contextMenu()) {
        claim(event);
        return;
      }
      if (keepsNativeContextMenu(event.target)) return;
      claim(event);
      open(
        event.currentTarget,
        event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined,
      );
    },
    keydown: (event) => {
      if (!isContextMenuKey(event) || keepsNativeContextMenu(event.target)) return;
      claim(event);
      open(event.currentTarget);
    },
    pointerdown: (event) => {
      pressed = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
      press.down(pointerOf(event), event);
    },
    pointermove: (event) => press.move(pointerOf(event)),
    pointerup: press.end,
    pointercancel: press.end,
    clickCapture: (event) => {
      if (press.click()) claim(event);
    },
  };
}
