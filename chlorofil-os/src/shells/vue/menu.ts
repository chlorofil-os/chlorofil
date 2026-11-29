/**
 * The Vue shell's menus (spec 05-shell §3.2, 10-shell-conformance §3.5), for `PopupMenu.vue`,
 * `MenuEntries.vue` and the menu buttons: the entries a menu draws (shell-common/menuEntries.ts,
 * re-exported for the components), the open menu's session on the
 * menus' controller (shell-common/menuController.ts `createMenuController`: keys, choosing, the
 * submenu, where focus goes), its placement as a manual popover in the top layer (decision 184:
 * under its opener by CSS anchor positioning, or at the pointer), its exit copy, the press
 * outside it, and the menu button (APG). The rules are the controller's and overlays.ts'.
 */
import {
  computed,
  type ComputedRef,
  onBeforeUnmount,
  onMounted,
  type Ref,
  ref,
  shallowRef,
} from "vue";
import { useControllerSelect } from "@/bindings/vue";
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

export {
  cardMenuEntry,
  isDisabled,
  itemsOf,
  MENU_POPUP_ATTR,
  menuHost,
  menuId,
  modShortcut,
  SUBMENU_ATTR,
} from "@/shell-common/menuEntries";
export type {
  MenuAnchor,
  MenuEntry,
  MenuItemEntry,
  MenuShortcut,
} from "@/shell-common/menuEntries";

/** What `useMenu` reads from its component. */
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

/** The open submenu as `PopupMenu.vue` draws it. */
export interface OpenSubmenu {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  readonly item: HTMLElement;
}

/** What `useMenu` gives the template. */
export interface MenuState {
  readonly controller: MenuController;
  readonly submenu: Readonly<Ref<string | null>>;
  readonly open: ComputedRef<OpenSubmenu | null>;
  readonly popupClass: string;
  readonly onKeydown: (event: KeyboardEvent) => void;
  readonly onPointermove: (event: PointerEvent) => void;
  readonly onClick: (event: MouseEvent) => void;
}

/**
 * One open menu (WAI-ARIA APG menu pattern, spec 05-shell §3.2) on `popup`: shown as a manual
 * popover on mount and placed under its anchor or at the pointer, the initial item focused; a
 * press outside it (not on its opener or its submenu) closes it; keys, a click on an item and a
 * pointer move go to its controller. On unmount it leaves an exit copy that fades out.
 */
export function useMenu(source: () => MenuSource, popup: Ref<HTMLElement | null>): MenuState {
  const first = source();
  const elements = () => [
    ...(popup.value?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? []),
  ];
  const controller = createMenuController({
    items: () => itemModels(source().entries()),
    side: first.submenuOf !== undefined,
    page: {
      focused: () => elements().findIndex((el) => el === document.activeElement),
      focus: (index) => elements()[index]?.focus(),
      focusSubmenu: () =>
        document
          .querySelector<HTMLElement>(`[${SUBMENU_ATTR}="${first.id}"] [data-menu-item]`)
          ?.focus({ preventScroll: true }),
      returnFocus: () => {
        const { returnFocus, opener } = source();
        if (returnFocus) returnFocus();
        else opener?.focus();
      },
      tabOut: () => source().opener?.focus(),
    },
    onClose: (reason) => source().onClose(reason),
  });
  const submenu = useControllerSelect(controller, (now) => now.submenu);
  const open = computed<OpenSubmenu | null>(() => {
    const key = submenu.value;
    if (key === null) return null;
    const entry = itemsOf(source().entries()).find((item) => item.key === key);
    const item = popup.value?.querySelector<HTMLElement>(`[data-menu-key="${CSS.escape(key)}"]`);
    if (!entry?.submenu || !item) return null;
    return {
      id: `${first.id}-${key}`,
      label: entry.submenu.label,
      entries: entry.submenu.entries.map((sub) =>
        sub.kind === "item" && !sub.submenu
          ? { ...sub, onSelect: () => controller.select(sub.onSelect) }
          : sub,
      ),
      item,
    };
  });
  const anchored = first.anchor instanceof HTMLElement;
  const popupClass = cn(
    menuPopup,
    anchored && (first.submenuOf ? menuSubmenu : menuAnchored(first.align)),
    first.fitBelow && anchored ? menuFitBelow : first.heightClass,
    first.extraClass,
  );

  const onPointerDown = (event: PointerEvent) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (popup.value?.contains(target) || source().opener?.contains(target)) return;
    if (target instanceof Element && target.closest(`[${SUBMENU_ATTR}="${first.id}"]`)) return;
    controller.close("outside");
  };
  let unanchor: (() => void) | undefined;
  onMounted(() => {
    const menu = popup.value;
    if (!menu) return;
    finishExits();
    if (!menu.matches(":popover-open")) menu.showPopover();
    const { anchor, initialKey, initialFocus } = source();
    if (anchor instanceof HTMLElement) unanchor = anchorMenu(menu, anchor);
    else placeAtPoint(menu, anchor);
    const at = initialMenuIndex(itemModels(source().entries()), { initialKey, initialFocus });
    (elements()[at] ?? menu).focus({ preventScroll: true });
    document.addEventListener("pointerdown", onPointerDown, true);
  });
  onBeforeUnmount(() => {
    document.removeEventListener("pointerdown", onPointerDown, true);
    unanchor?.();
    const menu = popup.value;
    if (!menu) return;
    const play = captureExit(menu, true);
    if (menu.matches(":popover-open")) menu.hidePopover();
    queueMicrotask(() => {
      if (!menu.isConnected) play?.();
    });
  });

  return {
    controller,
    submenu,
    open,
    popupClass,
    onKeydown: (event) => {
      if (!(event.target instanceof Node) || !popup.value?.contains(event.target)) {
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
      if (!(target instanceof Element) || !popup.value?.contains(target)) return;
      const item = target.closest<HTMLElement>("[data-menu-item]");
      if (item) controller.hover(elements().indexOf(item));
    },
    onClick: (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const item = target.closest<HTMLElement>("[data-menu-item]");
      if (item && popup.value?.contains(item)) controller.choose(elements().indexOf(item));
    },
  };
}

/** What a menu button's state gives its template. */
export interface MenuButtonState {
  /** The opened menu's initial focus, or null while it is closed. */
  readonly open: Readonly<Ref<"first" | "last" | null>>;
  /** The button the open menu hangs from. */
  readonly opener: Readonly<Ref<HTMLElement | null>>;
  readonly id: string;
  /** The trigger's ARIA (APG menu button). */
  readonly aria: ComputedRef<Record<string, string | undefined>>;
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
  const open = ref<"first" | "last" | null>(null);
  const opener = shallowRef<HTMLElement | null>(null);
  const id = menuId();
  const show = (event: Event, focus: "first" | "last") => {
    if (event.currentTarget instanceof HTMLElement) opener.value = event.currentTarget;
    if (!activate?.()) open.value = focus;
  };
  return {
    open,
    opener,
    id,
    aria: computed(() => ({
      "aria-haspopup": "menu",
      "aria-expanded": open.value ? "true" : "false",
      "aria-controls": open.value ? id : undefined,
    })),
    onClick: (event) => {
      event.stopPropagation();
      if (open.value) open.value = null;
      else show(event, "first");
    },
    onKeydown: (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      event.stopPropagation();
      show(event, event.key === "ArrowDown" ? "first" : "last");
    },
    close: () => {
      open.value = null;
    },
  };
}
