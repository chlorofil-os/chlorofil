/**
 * The Svelte shell's menus (spec 05-shell §3.2, 10-shell-conformance §3.5), for `PopupMenu.svelte`,
 * `MenuEntries.svelte` and the menu buttons: the entries a menu draws
 * (shell-common/menuEntries.ts), the open menu's session on the menus' controller
 * (shell-common/menuController.ts `createMenuController`: keys, choosing, the submenu, where focus
 * goes), its placement as a manual popover in the top layer (decision 184: under its opener by CSS
 * anchor positioning, or at the pointer), its exit copy (taken by the `overlayExit` transition
 * while the popup is still shown, played once Svelte has removed it), the press outside it, and the
 * menu button (APG). The rules are the controller's and overlays.ts'.
 */
import { onDestroy, onMount } from "svelte";
import type { TransitionConfig } from "svelte/transition";
import { controllerState } from "@/bindings/svelte";
import { cn } from "@/lib/cn";
import { menuAnchored, menuFitBelow, menuPopup, menuSubmenu } from "@/shell-common/classes";
import {
  createMenuController,
  initialMenuIndex,
  type MenuCloseReason,
  type MenuController,
} from "@/shell-common/menuController";
import {
  itemModels,
  itemsOf,
  type MenuAnchor,
  type MenuEntry,
  menuId,
  SUBMENU_ATTR,
} from "@/shell-common/menuEntries";
import {
  anchorMenu,
  captureExit,
  finishExits,
  focusMenuItemAt,
  placeAtPoint,
} from "@/shell-common/overlays";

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

/**
 * What `useMenu` reads from its component, taken once when the menu mounts (an owner re-keys a
 * menu whose anchor changes); only `entries` is read live. Read later, the owner's props may be
 * gone already: closing clears the state an owner draws the menu from before focus returns.
 */
export interface MenuSource {
  readonly id: string;
  readonly entries: () => readonly MenuEntry[];
  readonly anchor: MenuAnchor;
  readonly align: "start" | "end";
  readonly initialFocus: "first" | "last";
  readonly initialKey: string | undefined;
  readonly heightClass: string;
  readonly fitBelow: boolean;
  readonly extraClass: string | undefined;
  readonly submenuOf: string | undefined;
  /** Never "outside": the opener, whose own click toggles the menu. */
  readonly opener: HTMLElement | null;
  readonly onClose: (reason: MenuCloseReason) => void;
  /** Focus after Escape and before a chosen item runs; the opener by default. */
  readonly returnFocus: (() => void) | undefined;
}

/** The open submenu as `PopupMenu.svelte` draws it. */
export interface OpenSubmenu {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  readonly item: HTMLElement;
}

/** What `useMenu` gives the template. */
export interface MenuState {
  readonly controller: MenuController;
  readonly submenu: string | null;
  readonly open: OpenSubmenu | null;
  readonly popupClass: string;
  readonly onKeydown: (event: KeyboardEvent) => void;
  readonly onPointermove: (event: PointerEvent) => void;
  readonly onClick: (event: MouseEvent) => void;
}

/**
 * One open menu (WAI-ARIA APG menu pattern, spec 05-shell §3.2) on `popup`: shown as a manual
 * popover on mount and placed under its anchor or at the pointer, the initial item focused; a
 * press outside it (not on its opener or its submenu) closes it; keys, a click on an item and a
 * pointer move go to its controller.
 */
export function useMenu(source: MenuSource, popup: () => HTMLElement | undefined): MenuState {
  const elements = () => [...(popup()?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? [])];
  const controller = createMenuController({
    items: () => itemModels(source.entries()),
    side: source.submenuOf !== undefined,
    page: {
      focused: () => elements().findIndex((el) => el === document.activeElement),
      focus: (index) => elements()[index]?.focus(),
      focusSubmenu: () =>
        document
          .querySelector<HTMLElement>(`[${SUBMENU_ATTR}="${source.id}"] [data-menu-item]`)
          ?.focus({ preventScroll: true }),
      returnFocus: () => {
        const { returnFocus, opener } = source;
        if (returnFocus) returnFocus();
        else opener?.focus();
      },
      tabOut: () => source.opener?.focus(),
    },
    onClose: (reason) => source.onClose(reason),
  });
  const submenu = controllerState(controller, (now) => now.submenu);
  const open = $derived.by((): OpenSubmenu | null => {
    const key = submenu.current;
    if (key === null) return null;
    const entry = itemsOf(source.entries()).find((item) => item.key === key);
    const item = popup()?.querySelector<HTMLElement>(`[data-menu-key="${CSS.escape(key)}"]`);
    if (!entry?.submenu || !item) return null;
    return {
      id: `${source.id}-${key}`,
      label: entry.submenu.label,
      entries: entry.submenu.entries.map((sub) =>
        sub.kind === "item" && !sub.submenu
          ? { ...sub, onSelect: () => controller.select(sub.onSelect) }
          : sub,
      ),
      item,
    };
  });
  const anchored = source.anchor instanceof HTMLElement;
  const popupClass = cn(
    menuPopup,
    anchored && (source.submenuOf ? menuSubmenu : menuAnchored(source.align)),
    source.fitBelow && anchored ? menuFitBelow : source.heightClass,
    source.extraClass,
  );

  const onPointerDown = (event: PointerEvent) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (popup()?.contains(target) || source.opener?.contains(target)) return;
    if (target instanceof Element && target.closest(`[${SUBMENU_ATTR}="${source.id}"]`)) return;
    controller.close("outside");
  };
  let unanchor: (() => void) | undefined;
  let shown: HTMLElement | undefined;
  onMount(() => {
    const menu = popup();
    if (!menu) return;
    shown = menu;
    finishExits();
    if (!menu.matches(":popover-open")) menu.showPopover();
    const { anchor, initialKey, initialFocus } = source;
    if (anchor instanceof HTMLElement) unanchor = anchorMenu(menu, anchor);
    else placeAtPoint(menu, anchor);
    const at = initialMenuIndex(itemModels(source.entries()), { initialKey, initialFocus });
    (elements()[at] ?? menu).focus({ preventScroll: true });
    document.addEventListener("pointerdown", onPointerDown, true);
  });
  onDestroy(() => {
    document.removeEventListener("pointerdown", onPointerDown, true);
    unanchor?.();
    playExit(shown);
  });

  return {
    controller,
    get submenu() {
      return submenu.current;
    },
    get open() {
      return open;
    },
    popupClass,
    onKeydown: (event) => {
      if (!(event.target instanceof Node) || !popup()?.contains(event.target)) {
        if (event.key === "Tab") controller.close("tab");
        return;
      }
      if (!controller.key(event)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    onPointermove: (event) => {
      const target = event.target;
      focusMenuItemAt(target);
      if (!(target instanceof Element) || !popup()?.contains(target)) return;
      const item = target.closest<HTMLElement>("[data-menu-item]");
      if (item) controller.hover(elements().indexOf(item));
    },
    onClick: (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const item = target.closest<HTMLElement>("[data-menu-item]");
      if (item && popup()?.contains(item)) controller.choose(elements().indexOf(item));
    },
  };
}

/** What a menu button's state gives its template. */
export interface MenuButtonState {
  /** The opened menu's initial focus, or null while it is closed. */
  readonly open: "first" | "last" | null;
  /** The button the open menu hangs from. */
  readonly opener: HTMLElement | null;
  readonly id: string;
  /** The trigger's ARIA (APG menu button). */
  readonly aria: Record<string, string | undefined>;
  readonly onClick: (event: MouseEvent) => void;
  readonly onKeydown: (event: KeyboardEvent) => void;
  readonly close: () => void;
}

/**
 * A menu button (APG): Enter, Space or Down open its menu on the first item, Up on the last; a
 * click toggles it, unless `activate` acts instead (true: Plus with one addable type adds it,
 * spec 05-shell §4.2). Closing without choosing returns focus to the button (the menu's default).
 */
export function useMenuButton(activate?: () => boolean): MenuButtonState {
  let open = $state<"first" | "last" | null>(null);
  let opener = $state.raw<HTMLElement | null>(null);
  const id = menuId();
  const show = (event: Event, focus: "first" | "last") => {
    if (event.currentTarget instanceof HTMLElement) opener = event.currentTarget;
    if (!activate?.()) open = focus;
  };
  const aria = $derived({
    "aria-haspopup": "menu",
    "aria-expanded": open ? "true" : "false",
    "aria-controls": open ? id : undefined,
  });
  return {
    get open() {
      return open;
    },
    get opener() {
      return opener;
    },
    id,
    get aria() {
      return aria;
    },
    onClick: (event) => {
      event.stopPropagation();
      if (open) open = null;
      else show(event, "first");
    },
    onKeydown: (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      event.stopPropagation();
      show(event, event.key === "ArrowDown" ? "first" : "last");
    },
    close: () => {
      open = null;
    },
  };
}
