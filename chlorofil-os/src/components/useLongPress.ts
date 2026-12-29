import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CardId } from "@/core";
import type { CardActions } from "@/components/cardActions";
import { useLatest } from "@/components/hooks";
import { isContextMenuKey, keepsNativeContextMenu } from "@/lib/dom";
import { createLongPress, type PressPoint, type PressPointer } from "@/shell-common/menuController";

interface LongPressHandlers {
  readonly onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: () => void;
  readonly onPointerCancel: () => void;
  readonly onClickCapture: (e: MouseEvent<HTMLElement>) => void;
  readonly onContextMenu: (e: MouseEvent<HTMLElement>) => void;
}

/**
 * Long-press opens the card menu at the press point (spec 05-shell §3): the click that follows is
 * swallowed, and a native `contextmenu` from the same press is ignored. Mouse right-click goes to
 * `onContextMenu` unchanged.
 */
function useLongPress(
  onLongPress: (at: PressPoint, element: HTMLElement) => void,
  onContextMenu: (e: MouseEvent<HTMLElement>) => void,
): LongPressHandlers {
  const latest = useLatest({ onLongPress, onContextMenu });
  const element = useRef<HTMLElement | null>(null);
  const [press] = useState(() =>
    createLongPress({
      onLongPress: (at) => {
        if (element.current) latest.current.onLongPress(at, element.current);
      },
    }),
  );

  return useMemo<LongPressHandlers>(
    () => ({
      onPointerDown: (e) => {
        element.current = e.currentTarget;
        press.down(pointerOf(e), e.nativeEvent);
      },
      onPointerMove: (e) => press.move(pointerOf(e)),
      onPointerUp: press.end,
      onPointerCancel: press.end,
      onClickCapture: (e) => {
        if (!press.click()) return;
        e.preventDefault();
        e.stopPropagation();
      },
      onContextMenu: (e) => {
        if (press.contextMenu()) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        latest.current.onContextMenu(e);
      },
    }),
    [latest, press],
  );
}

function pointerOf(e: PointerEvent<HTMLElement>): PressPointer {
  return { pointerId: e.pointerId, pointerType: e.pointerType, x: e.clientX, y: e.clientY };
}

export interface ContextMenuTriggers extends LongPressHandlers {
  readonly onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Every context-menu entry point of one element (spec 05-shell §3): right-click, Shift+F10 or the
 * ContextMenu key, and long-press. `open` gets the element (the opener, where focus returns) and
 * the pointer position; keyboard entry points get none and are claimed on keydown, so the browser
 * does not also fire `contextmenu`. Text fields and the breadcrumb keep the browser's menu.
 */
export function useContextMenuTriggers(
  open: (opener: HTMLElement, at?: { x: number; y: number }) => void,
): ContextMenuTriggers {
  const latest = useLatest(open);
  const longPress = useLongPress(
    (at, element) => latest.current(element, at),
    (e) => {
      if (keepsNativeContextMenu(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      latest.current(e.currentTarget, e.button === 2 ? { x: e.clientX, y: e.clientY } : undefined);
    },
  );
  return useMemo(
    () => ({
      ...longPress,
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (!isContextMenuKey(e) || keepsNativeContextMenu(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        latest.current(e.currentTarget);
      },
    }),
    [longPress, latest],
  );
}

export function useCardMenuTriggers(id: CardId, actions: CardActions): ContextMenuTriggers {
  return useContextMenuTriggers((opener, at) =>
    actions.openMenu({ cardId: id, opener, trigger: "context", ...(at ? { at } : {}) }),
  );
}
