/** One open menu on its popup element, and the state of a menu button (WAI-ARIA APG). */
import { cn } from "@/lib/cn";
import { menuAnchored, menuFitBelow, menuPopup, menuSubmenu } from "./classes";
import { type Controller, createController, type Stop } from "./controller";
import {
  createMenuController,
  initialMenuIndex,
  type MenuCloseReason,
  type MenuController,
} from "./menuController";
import {
  itemModels,
  itemsOf,
  type MenuAnchor,
  type MenuEntry,
  menuId,
  SUBMENU_ATTR,
} from "./menuEntries";
import { anchorMenu, finishExits, focusMenuItemAt, placeAtPoint } from "./overlays";

/** What a menu's owner gives it. */
export interface MenuSource {
  readonly id: string;
  /** The entries now: read on every key and choice. */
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

/** The open submenu as a shell draws it. */
interface OpenSubmenu {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  readonly item: HTMLElement;
}

export interface MenuSession {
  readonly controller: MenuController;
  readonly popupClass: string;
  /**
   * Shows the rendered popup as a manual popover under its anchor or at the pointer, focuses the
   * initial item, and closes the menu on a press outside it (not on its opener or its submenu)
   * until stopped.
   */
  readonly show: () => Stop;
  /** The submenu of the item keyed `key`; its choices run through this menu's controller. */
  readonly submenuOf: (key: string | null) => OpenSubmenu | null;
  readonly keydown: (event: KeyboardEvent) => void;
  readonly pointermove: (event: PointerEvent) => void;
  readonly click: (event: MouseEvent) => void;
}

/**
 * One open menu (WAI-ARIA APG menu pattern, spec 05-shell §3.2) on the element `popup` returns.
 * `source` is read again as the menu closes: a shell whose props are gone by then returns the
 * values it took when the menu opened.
 */
export function createMenuSession(
  source: () => MenuSource,
  popup: () => HTMLElement | null | undefined,
): MenuSession {
  const { id, submenuOf, anchor, align, heightClass, fitBelow, extraClass } = source();
  const items = () => [...(popup()?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? [])];
  const itemAt = (target: EventTarget | null) => {
    const item = target instanceof Element && target.closest<HTMLElement>("[data-menu-item]");
    return item && popup()?.contains(item) ? items().indexOf(item) : undefined;
  };
  const controller = createMenuController({
    items: () => itemModels(source().entries()),
    side: submenuOf !== undefined,
    page: {
      focused: () => items().findIndex((el) => el === document.activeElement),
      focus: (index) => items()[index]?.focus(),
      focusSubmenu: () =>
        document
          .querySelector<HTMLElement>(`[${SUBMENU_ATTR}="${id}"] [data-menu-item]`)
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
  const onPointerDown = ({ target }: PointerEvent) => {
    if (!(target instanceof Node)) return;
    if (popup()?.contains(target) || source().opener?.contains(target)) return;
    if (target instanceof Element && target.closest(`[${SUBMENU_ATTR}="${id}"]`)) return;
    controller.close("outside");
  };
  const anchored = anchor instanceof HTMLElement;

  return {
    controller,
    popupClass: cn(
      menuPopup,
      anchored && (submenuOf ? menuSubmenu : menuAnchored(align)),
      fitBelow && anchored ? menuFitBelow : heightClass,
      extraClass,
    ),
    show: () => {
      const menu = popup();
      if (!menu) return () => undefined;
      finishExits();
      if (!menu.matches(":popover-open")) menu.showPopover();
      const now = source();
      let unanchor: Stop | undefined;
      if (now.anchor instanceof HTMLElement) unanchor = anchorMenu(menu, now.anchor);
      else placeAtPoint(menu, now.anchor);
      (items()[initialMenuIndex(itemModels(now.entries()), now)] ?? menu).focus({
        preventScroll: true,
      });
      document.addEventListener("pointerdown", onPointerDown, true);
      return () => {
        document.removeEventListener("pointerdown", onPointerDown, true);
        unanchor?.();
      };
    },
    submenuOf: (key) => {
      if (key === null) return null;
      const submenu = itemsOf(source().entries()).find((item) => item.key === key)?.submenu;
      const item = popup()?.querySelector<HTMLElement>(`[data-menu-key="${CSS.escape(key)}"]`);
      if (!submenu || !item) return null;
      return {
        id: `${id}-${key}`,
        label: submenu.label,
        entries: submenu.entries.map((sub) =>
          sub.kind === "item" && !sub.submenu
            ? { ...sub, onSelect: () => controller.select(sub.onSelect) }
            : sub,
        ),
        item,
      };
    },
    keydown: (event) => {
      if (!(event.target instanceof Node) || !popup()?.contains(event.target)) {
        if (event.key === "Tab") controller.close("tab");
        return;
      }
      if (!controller.key(event)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    pointermove: ({ target }) => {
      focusMenuItemAt(target);
      const index = itemAt(target);
      if (index !== undefined) controller.hover(index);
    },
    click: ({ target }) => {
      const index = itemAt(target);
      if (index !== undefined) controller.choose(index);
    },
  };
}

/** What a menu button shows. */
interface MenuButtonSnapshot {
  /** The opened menu's initial focus, or null while it is closed. */
  readonly open: "first" | "last" | null;
  /** The button the open menu hangs from. */
  readonly opener: HTMLElement | null;
  /** The trigger's ARIA. */
  readonly aria: Record<string, string | undefined>;
  /** Counts the openings. */
  readonly session: number;
}

export interface MenuButtonController extends Controller<MenuButtonSnapshot> {
  readonly id: string;
  readonly click: (event: MouseEvent) => void;
  readonly keydown: (event: KeyboardEvent) => void;
  readonly close: () => void;
}

/**
 * A menu button (APG): Enter, Space or Down open its menu on the first item, Up on the last; a
 * click toggles it, unless `activate` acts instead (true: Plus with one addable type adds it,
 * spec 05-shell §4.2). Closing without choosing returns focus to the button (the menu's default).
 */
export function createMenuButton(activate?: () => boolean): MenuButtonController {
  const id = menuId();
  const aria = (open: boolean) => ({
    "aria-haspopup": "menu",
    "aria-expanded": open ? "true" : "false",
    "aria-controls": open ? id : undefined,
  });
  const { controller, state } = createController<MenuButtonSnapshot>({
    open: null,
    opener: null,
    aria: aria(false),
    session: 0,
  });
  const show = ({ currentTarget }: Event, open: "first" | "last") => {
    if (currentTarget instanceof HTMLElement)
      state.update((now) => ({ ...now, opener: currentTarget }));
    if (activate?.()) return;
    state.update((now) => ({ ...now, open, aria: aria(true), session: now.session + 1 }));
  };
  const close = () => state.update((now) => ({ ...now, open: null, aria: aria(false) }));
  return {
    ...controller,
    id,
    close,
    click: (event) => {
      event.stopPropagation();
      if (state.get().open) close();
      else show(event, "first");
    },
    keydown: (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      event.stopPropagation();
      show(event, event.key === "ArrowDown" ? "first" : "last");
    },
  };
}
