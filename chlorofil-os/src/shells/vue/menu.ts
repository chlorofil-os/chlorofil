/** Vue bindings for the menus and menu buttons; the rules are shell-common/menuSession.ts. */
import { computed, type ComputedRef, onBeforeUnmount, onMounted, type Ref } from "vue";
import { useControllerSelect } from "@/bindings/vue";
import type { Stop } from "@/shell-common/controller";
import {
  createMenuButton,
  createMenuSession,
  type MenuButtonController,
  type MenuSession,
  type MenuSource,
} from "@/shell-common/menuSession";
import { captureExit } from "@/shell-common/overlays";

export {
  cardMenuEntry,
  isDisabled,
  MENU_POPUP_ATTR,
  menuHost,
  modShortcut,
  SUBMENU_ATTR,
} from "@/shell-common/menuEntries";
export type { MenuAnchor, MenuEntry, MenuItemEntry } from "@/shell-common/menuEntries";

/** What `useMenu` gives the template. */
interface MenuState extends MenuSession {
  /** The key of the item whose submenu is open. */
  readonly submenu: Readonly<Ref<string | null>>;
  readonly open: ComputedRef<ReturnType<MenuSession["submenuOf"]>>;
}

/** The menu open on `popup` while the component is mounted; it leaves an exit copy. */
export function useMenu(source: () => MenuSource, popup: Ref<HTMLElement | null>): MenuState {
  const session = createMenuSession(source, () => popup.value);
  const submenu = useControllerSelect(session.controller, (now) => now.submenu);
  let stop: Stop | undefined;
  onMounted(() => {
    stop = session.show();
  });
  onBeforeUnmount(() => {
    stop?.();
    const menu = popup.value;
    if (!menu) return;
    const play = captureExit(menu, true);
    if (menu.matches(":popover-open")) menu.hidePopover();
    queueMicrotask(() => {
      if (!menu.isConnected) play?.();
    });
  });
  return { ...session, submenu, open: computed(() => session.submenuOf(submenu.value)) };
}

/** What a menu button's state gives its template. */
export interface MenuButtonState extends MenuButtonController {
  /** The opened menu's initial focus, or null while it is closed. */
  readonly open: Readonly<Ref<"first" | "last" | null>>;
  /** The button the open menu hangs from. */
  readonly opener: Readonly<Ref<HTMLElement | null>>;
  /** The trigger's ARIA. */
  readonly aria: Readonly<Ref<Record<string, string | undefined>>>;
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
