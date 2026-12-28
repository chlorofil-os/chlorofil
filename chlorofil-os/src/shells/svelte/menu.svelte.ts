/** Svelte bindings for the menus and menu buttons; the rules are shell-common/menuSession.ts. */
import { onDestroy, onMount } from "svelte";
import type { TransitionConfig } from "svelte/transition";
import { controllerState } from "@/bindings/svelte";
import type { Stop } from "@/shell-common/controller";
import {
  createMenuButton,
  createMenuSession,
  type MenuButtonController,
  type MenuSession,
  type MenuSource,
} from "@/shell-common/menuSession";
import { captureExit } from "@/shell-common/overlays";

/** The exit copies taken by `overlayExit`, played once their overlay has left the page. */
const exits = new WeakMap<Element, () => void>();

/**
 * An `out:` transition (`|global`) that takes the exit copy of an overlay (a menu, a modal dialog)
 * while it is still shown and closes it (hides the popover, closes the dialog); `playExit` shows
 * the copy once Svelte has removed the overlay.
 */
export function overlayExit(node: HTMLElement): TransitionConfig {
  const play = captureExit(node, true);
  if (play) exits.set(node, play);
  if (node instanceof HTMLDialogElement) {
    if (node.open) node.close();
  } else if (node.matches(":popover-open")) {
    node.hidePopover();
  }
  return { duration: 0 };
}

/** Plays the exit copy `overlayExit` took of `node`, once it is out of the page. */
export function playExit(node: HTMLElement | undefined): void {
  if (!node) return;
  const play = exits.get(node);
  exits.delete(node);
  queueMicrotask(() => {
    if (!node.isConnected) play?.();
  });
}

/** What `useMenu` gives the template. */
interface MenuState extends MenuSession {
  /** The key of the item whose submenu is open. */
  readonly submenu: string | null;
  readonly open: ReturnType<MenuSession["submenuOf"]>;
}

/**
 * The menu open on `popup` while the component is mounted. `source` is taken once (an owner
 * re-keys a menu whose anchor changes): closing clears the state an owner draws the menu from
 * before focus returns, so its props may be gone by then.
 */
export function useMenu(source: MenuSource, popup: () => HTMLElement | undefined): MenuState {
  const session = createMenuSession(() => source, popup);
  const submenu = controllerState(session.controller, (now) => now.submenu);
  const open = $derived(session.submenuOf(submenu.current));
  let shown: HTMLElement | undefined;
  let stop: Stop | undefined;
  onMount(() => {
    shown = popup();
    stop = session.show();
  });
  onDestroy(() => {
    stop?.();
    playExit(shown);
  });
  return {
    ...session,
    get submenu() {
      return submenu.current;
    },
    get open() {
      return open;
    },
  };
}

/** What a menu button's state gives its template. */
export interface MenuButtonState extends MenuButtonController {
  /** The opened menu's initial focus, or null while it is closed. */
  readonly open: "first" | "last" | null;
  /** The button the open menu hangs from. */
  readonly opener: HTMLElement | null;
  /** The trigger's ARIA. */
  readonly aria: Record<string, string | undefined>;
}

/** A menu button (shell-common/menuSession.ts `createMenuButton`). */
export function useMenuButton(activate?: () => boolean): MenuButtonState {
  const button = createMenuButton(activate);
  const open = controllerState(button, (now) => now.open);
  const opener = controllerState(button, (now) => now.opener);
  const aria = controllerState(button, (now) => now.aria);
  return {
    ...button,
    get open() {
      return open.current;
    },
    get opener() {
      return opener.current;
    },
    get aria() {
      return aria.current;
    },
  };
}
