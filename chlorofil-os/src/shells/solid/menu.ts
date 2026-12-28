/** Solid bindings for the menus and menu buttons; the rules are shell-common/menuSession.ts. */
import { type Accessor, createMemo, onCleanup, onMount } from "solid-js";
import { useControllerSelect } from "@/bindings/solid";
import type { Stop } from "@/shell-common/controller";
import {
  createMenuButton,
  createMenuSession,
  type MenuButtonController,
  type MenuSession,
  type MenuSource,
} from "@/shell-common/menuSession";
import { captureExit } from "@/shell-common/overlays";

/** What `useMenu` gives the component. */
interface MenuState extends MenuSession {
  /** The key of the item whose submenu is open. */
  readonly submenu: Accessor<string | null>;
  readonly open: Accessor<ReturnType<MenuSession["submenuOf"]>>;
}

/**
 * The menu open on `popup` while the component is mounted; it leaves an exit copy. `source` is
 * taken once (an owner re-keys a menu whose anchor changes): closing clears the state an owner
 * draws the menu from before focus returns, so its props may be gone by then.
 */
export function useMenu(source: MenuSource, popup: () => HTMLElement | undefined): MenuState {
  const session = createMenuSession(() => source, popup);
  const submenu = useControllerSelect(session.controller, (now) => now.submenu);
  let stop: Stop | undefined;
  onMount(() => {
    stop = session.show();
  });
  onCleanup(() => {
    stop?.();
    const menu = popup();
    if (!menu) return;
    const play = captureExit(menu, true);
    if (menu.matches(":popover-open")) menu.hidePopover();
    queueMicrotask(() => {
      if (!menu.isConnected) play?.();
    });
  });
  return { ...session, submenu, open: createMemo(() => session.submenuOf(submenu())) };
}

/** What a menu button's state gives its component. */
export interface MenuButtonState extends MenuButtonController {
  /** The opened menu's initial focus, or null while it is closed. */
  readonly open: Accessor<"first" | "last" | null>;
  /** The button the open menu hangs from. */
  readonly opener: Accessor<HTMLElement | null>;
  /** The trigger's ARIA. */
  readonly aria: Accessor<Record<string, string | undefined>>;
}

/** A menu button (shell-common/menuSession.ts `createMenuButton`). */
export function useMenuButton(activate?: () => boolean): MenuButtonState {
  const button = createMenuButton(activate);
  return {
    ...button,
    open: useControllerSelect(button, (now) => now.open),
    opener: useControllerSelect(button, (now) => now.opener),
    aria: useControllerSelect(button, (now) => now.aria),
  };
}
