/**
 * The Web Components shell's one menu (spec 05-shell §3.2, WAI-ARIA APG menu pattern) and the
 * context-menu entry points of an element. A manual `popover` in the top layer, so a tile's clipping
 * does not cut it; its keys and submenus are shell-common/menuController.ts's.
 */
import type { IconRef } from "@/core";
import { cn } from "@/lib/cn";
import { isContextMenuKey, listen } from "@/lib/dom";
import {
  menuAnchored,
  menuGroupLabel,
  menuItem,
  menuItemCheck,
  menuItemChevron,
  menuItemDescription,
  menuItemHint,
  menuItemIcon,
  menuItemLabel,
  menuItemTone,
  menuNote,
  menuPopup,
  menuSeparator,
  menuSubmenu,
  menuSyncStatus,
  workspaceMenuGrid,
  workspaceMenuNextColumn,
} from "@/shell-common/classes";
import { CRUMB_MENU_HEIGHT } from "@/shell-common/breadcrumb";
import {
  anchorMenu,
  captureExit,
  finishExits,
  focusMenuItemAt,
  modalOf,
  placeAtPoint,
} from "@/shell-common/overlays";
import { dialogId } from "@/shell-common/dialog";
import { focusedIn, h, iconElement, type IconResolver, place, setAttrs } from "@/shell-common/dom";
import {
  createLongPress,
  createMenuController,
  initialMenuIndex,
} from "@/shell-common/menuController";
import {
  isDisabled,
  itemModels,
  itemsOf,
  type MenuAnchor,
  type MenuEntry,
  type MenuItemEntry,
} from "@/shell-common/menuEntries";

interface PopupMenuOptions {
  readonly id?: string;
  readonly label: string;
  readonly describedBy?: string | undefined;
  readonly entries: readonly MenuEntry[];
  readonly anchor: MenuAnchor;
  /** Never "outside": its own click toggles the menu. Focus returns here. */
  readonly opener: HTMLElement;
  /** Focused on open (default the `current` item, else the first). */
  readonly initialFocus?: "first" | "last";
  /** Focused on open instead: the item with this key (the picked value, spec 03-views §1.7). */
  readonly initialKey?: string | undefined;
  /** Under the opener's `end` (default) or `start` edge. */
  readonly align?: "start" | "end";
  /** The height limit (default 60vh). */
  readonly heightClass?: string;
  /**
   * Where the popup is appended at a pointer position (a shadow root's frame, so the shell's styles
   * apply); under an element it goes into the opener's own root instead, as anchor names are
   * tree-scoped.
   */
  readonly host: Element;
  readonly resolver: IconResolver | undefined;
  /** Focus after Escape and before a chosen item runs; default the opener. */
  readonly returnFocus?: () => void;
  /** After it closed, for whatever reason. */
  readonly onClose?: () => void;
  /** Set on a submenu: placed beside `anchor` (its item), Left closes it, Tab runs this instead. */
  readonly onSubmenuTab?: () => void;
}

/** An open menu: `close` moves no focus; `element` is its popup. */
export interface PopupMenu {
  readonly close: () => void;
  /** Draws other entries in the open menu; what stays the same is left alone. */
  readonly update: (entries: readonly MenuEntry[], describedBy?: string) => void;
  readonly element: HTMLElement;
}

/**
 * The element a popup under `anchor` joins: the open modal dialog holding `anchor` (`modalOf`, the
 * rest of the page is inert), else the root `anchor` is in (its shadow root, else the document
 * body), so the anchor name the popup reads is in its tree.
 */
function anchorHost(anchor: HTMLElement): ParentNode {
  const modal = modalOf(anchor);
  if (modal) return modal;
  const root = anchor.getRootNode();
  return root instanceof ShadowRoot ? root : document.body;
}

/** The element of a menu item: icon, label, key hint, and the check of a checked or current one. */
function itemElement(entry: MenuItemEntry, resolver: IconResolver | undefined): HTMLButtonElement {
  const role = entry.role ?? "menuitem";
  const why = entry.disabledReason ?? null;
  const disabled = isDisabled(entry);
  return h(
    "button",
    {
      type: "button",
      role,
      tabindex: -1,
      "data-menu-item": "",
      "data-menu-key": entry.key,
      "data-label": entry.label,
      "aria-checked": role === "menuitem" ? null : String(!!entry.checked),
      "aria-current": entry.current ? "true" : null,
      "aria-haspopup": entry.submenu ? "menu" : null,
      "aria-expanded": entry.submenu ? "false" : null,
      "aria-disabled": disabled ? "true" : null,
      "aria-description": why,
      title: why,
      "aria-keyshortcuts": entry.shortcut?.aria,
      class: cn(menuItem, menuItemTone(disabled)),
    },
    entry.icon ? iconElement(entry.icon, resolver, 16, menuItemIcon) : null,
    h(
      "span",
      { class: menuItemLabel },
      entry.label,
      entry.description ? h("span", { class: menuItemDescription }, entry.description) : null,
    ),
    entry.shortcut
      ? h("span", { "aria-hidden": "true", class: menuItemHint(disabled) }, entry.shortcut.label)
      : null,
    entry.checked || entry.current
      ? iconElement({ name: "check" }, resolver, 14, menuItemCheck)
      : null,
    entry.submenu ? iconElement({ name: "chevron-right" }, resolver, 14, menuItemChevron) : null,
  );
}

/** A menu entry's element, its items in keyboard order. */
function entryElement(entry: MenuEntry, resolver: IconResolver | undefined): HTMLElement {
  const inner = (entries: readonly MenuEntry[]) =>
    entries.map((nested) => entryElement(nested, resolver));
  switch (entry.kind) {
    case "item":
      return itemElement(entry, resolver);
    case "separator":
      return h("div", { role: "separator", class: menuSeparator });
    case "group":
      return h(
        "div",
        { role: "group", "aria-label": entry.label },
        h("div", { role: "presentation", class: menuGroupLabel }, entry.label),
        ...inner(entry.entries),
      );
    case "status":
      return h(
        "div",
        { role: "presentation", class: menuNote },
        h(
          "div",
          { id: entry.id, class: menuSyncStatus },
          iconElement(entry.icon, resolver, 14, entry.alert ? "text-primary" : ""),
          entry.text,
        ),
      );
    case "columns":
      return h(
        "div",
        { role: "none", class: workspaceMenuGrid },
        ...entry.columns.map((column, i) =>
          h(
            "div",
            { role: "none", class: cn("min-w-0", i > 0 && workspaceMenuNextColumn) },
            ...inner(column),
          ),
        ),
      );
  }
}

/** The menus `openPopupMenu` has open, wherever they were appended. */
const openPopups = new Set<HTMLElement>();

/** Whether a menu of `openPopupMenu` is open (the hover peek waits, spec 05-shell §2.3). */
export function popupMenuOpen(): boolean {
  return openPopups.size > 0;
}

/** Opens a menu; it removes itself when it closes. */
export function openPopupMenu(options: PopupMenuOptions): PopupMenu {
  const { anchor, opener, host, resolver } = options;
  let { entries } = options;
  const side = options.onSubmenuTab !== undefined;
  const popup = h("div", {
    id: options.id,
    role: "menu",
    "aria-label": options.label,
    "aria-describedby": options.describedBy,
    tabindex: -1,
    popover: "manual",
    "data-menu-popup": "",
    class: cn(
      menuPopup,
      anchor instanceof HTMLElement && (side ? menuSubmenu : menuAnchored(options.align ?? "end")),
      options.heightClass ?? "max-h-[60vh]",
    ),
  });
  popup.append(...entries.map((entry) => entryElement(entry, resolver)));
  const items = () => [...popup.querySelectorAll<HTMLElement>("[data-menu-item]")];
  const itemAt = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>("[data-menu-item]") : null;
  let open = true;
  let release = (): void => undefined;
  let sub: { readonly key: string; readonly menu: PopupMenu } | null = null;
  let keyTarget: EventTarget | undefined;
  const focusBack = () => {
    if (options.returnFocus) options.returnFocus();
    else opener.focus();
  };
  const controller = createMenuController({
    items: () => itemModels(entries),
    side,
    page: {
      focused: () => items().findIndex((el) => el === keyTarget),
      focus: (index) => items()[index]?.focus(),
      focusSubmenu: () => sub?.menu.element.querySelector<HTMLElement>("[data-menu-item]")?.focus(),
      returnFocus: focusBack,
      tabOut: () => {
        if (options.onSubmenuTab) options.onSubmenuTab();
        else opener.focus();
      },
    },
    onClose: () => close(),
  });
  const close = () => {
    if (!open) return;
    open = false;
    controller.closeSubmenu();
    stopSub();
    openPopups.delete(popup);
    document.removeEventListener("pointerdown", onPointerDown, true);
    const play = captureExit(popup, true);
    if (popup.matches(":popover-open")) popup.hidePopover();
    popup.remove();
    release();
    play?.();
    options.onClose?.();
  };
  /** Draws the submenu the controller has open, and takes down one it closed. */
  const drawSub = () => {
    const key = controller.snapshot().submenu;
    if (sub?.key === key) return;
    const was = sub;
    sub = null;
    was?.menu.close();
    const entry = itemsOf(entries).find((one) => one.key === key);
    const button = items().find((el) => el.dataset["menuKey"] === key);
    if (!button || !entry?.submenu) return;
    button.setAttribute("aria-expanded", "true");
    const menu = openPopupMenu({
      label: entry.submenu.label,
      entries: entry.submenu.entries.map((child) =>
        child.kind === "item" && !child.submenu
          ? { ...child, onSelect: () => controller.select(child.onSelect) }
          : child,
      ),
      anchor: button,
      opener: button,
      initialFocus: "first",
      host,
      resolver,
      ...(options.heightClass ? { heightClass: options.heightClass } : {}),
      returnFocus: () => button.focus({ preventScroll: true }),
      onSubmenuTab: () => controller.close("tab"),
      onClose: () => {
        button.setAttribute("aria-expanded", "false");
        if (sub?.menu === menu) {
          sub = null;
          controller.closeSubmenu();
        }
      },
    });
    sub = { key: entry.key, menu };
  };
  const stopSub = controller.subscribe(drawSub);
  popup.addEventListener("pointermove", (event) => {
    focusMenuItemAt(event.target);
    const item = itemAt(event.target);
    if (item) controller.hover(items().indexOf(item));
  });
  popup.addEventListener("click", (event) => {
    const item = itemAt(event.target);
    if (!item) return;
    event.stopPropagation();
    controller.choose(items().indexOf(item));
  });
  popup.addEventListener("keydown", (event) => {
    keyTarget = event.composedPath()[0];
    if (!controller.key(event)) return;
    event.preventDefault();
    event.stopPropagation();
  });
  const onPointerDown = (event: PointerEvent) => {
    const path = event.composedPath();
    if (path.includes(popup) || path.includes(opener)) return;
    if (sub && path.includes(sub.menu.element)) return;
    controller.close("outside");
  };
  document.addEventListener("pointerdown", onPointerDown, true);
  openPopups.add(popup);
  finishExits();
  if (anchor instanceof HTMLElement) {
    anchorHost(anchor).append(popup);
    release = anchorMenu(popup, anchor);
    popup.showPopover();
  } else {
    host.append(popup);
    popup.showPopover();
    placeAtPoint(popup, anchor);
  }
  const first = items()[initialMenuIndex(itemModels(entries), options)];
  (first ?? popup).focus({ preventScroll: true });
  const update: PopupMenu["update"] = (next, describedBy) => {
    const was = entries.map((entry) => JSON.stringify(entry));
    entries = next;
    const focused = focusedIn(popup) !== null;
    setAttrs(popup, { "aria-describedby": describedBy });
    place(
      popup,
      next.map((entry, i) => {
        const same = popup.children[i];
        return same && JSON.stringify(entry) === was[i] ? same : entryElement(entry, resolver);
      }),
    );
    if (focused && !focusedIn(popup)) popup.focus({ preventScroll: true });
  };
  return { close, update, element: popup };
}

/** A menu item of `openListMenu`. */
interface ListMenuItem {
  readonly label: string;
  readonly icon?: IconRef;
  readonly current?: boolean;
  readonly onSelect: () => void;
}

/**
 * Down on the menu button `button` opens its menu on the first item, Up on the last (spec 05-shell
 * §3.2; Enter and Space are its click); nothing while it is disabled or opens no menu.
 */
export function openOnArrows(button: HTMLElement, open: (focusLast: boolean) => void): void {
  button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!button.hasAttribute("aria-haspopup")) return;
    event.preventDefault();
    event.stopPropagation();
    if (button.getAttribute("aria-disabled") !== "true") open(event.key === "ArrowUp");
  });
}

/** The list menus open now, by their menu button. */
const listMenus = new WeakMap<HTMLElement, PopupMenu>();

/**
 * A menu of `items` from the menu button `anchor` (Plus, crumb menus, spec 05-shell §2.2, §4.2),
 * named `label`: `openPopupMenu` in the anchor's shadow root (else the document body), at most
 * `CRUMB_MENU_HEIGHT` tall; `aria-expanded` and `aria-controls` on the anchor while it is open, and
 * a second press on the anchor closes it. `focusLast` opens it on its last item.
 */
export function openListMenu(
  anchor: HTMLElement,
  label: string,
  items: readonly ListMenuItem[],
  resolver: IconResolver | undefined,
  {
    align = "end",
    focusLast = false,
  }: { readonly align?: "start" | "end"; readonly focusLast?: boolean } = {},
): void {
  const open = listMenus.get(anchor);
  if (open) {
    open.close();
    return;
  }
  const root = anchor.getRootNode();
  const host = (root instanceof ShadowRoot ? root.firstElementChild : null) ?? document.body;
  const id = dialogId("list-menu");
  anchor.setAttribute("aria-expanded", "true");
  anchor.setAttribute("aria-controls", id);
  const menu = openPopupMenu({
    id,
    label,
    ...(focusLast ? { initialFocus: "last" } : {}),
    entries: items.map((item, i) => ({
      kind: "item",
      key: String(i),
      label: item.label,
      ...(item.icon ? { icon: item.icon } : {}),
      ...(item.current ? { current: true } : {}),
      onSelect: item.onSelect,
    })),
    anchor,
    opener: anchor,
    host,
    resolver,
    align,
    heightClass: CRUMB_MENU_HEIGHT,
    onClose: () => {
      listMenus.delete(anchor);
      anchor.setAttribute("aria-expanded", "false");
      anchor.removeAttribute("aria-controls");
    },
  });
  listMenus.set(anchor, menu);
}

/**
 * Text fields, editable text and `[data-native-menu]` keep the browser's own menu (spec 05-shell
 * §3).
 */
function keepsNativeMenu(event: Event): boolean {
  const target = event.composedPath()[0];
  return (
    target instanceof Element &&
    target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-native-menu]',
    ) !== null
  );
}

/**
 * Every context-menu entry point of `element` (spec 05-shell §3): right-click (at the pointer),
 * Shift+F10 or the ContextMenu key while it or a descendant has focus, and a touch long-press (at
 * the press; the click that follows is swallowed). `open` gets the opener (`element`) and the
 * position, if any. Returns the function that removes the listeners.
 */
export function contextMenuTriggers(
  element: HTMLElement,
  open: (opener: HTMLElement, at?: { readonly x: number; readonly y: number }) => void,
): () => void {
  const press = createLongPress({ onLongPress: (at) => open(element, at) });
  const onContextMenu = (event: MouseEvent) => {
    if (press.contextMenu()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (keepsNativeMenu(event)) return;
    event.preventDefault();
    event.stopPropagation();
    open(element, event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isContextMenuKey(event) || keepsNativeMenu(event)) return;
    event.preventDefault();
    event.stopPropagation();
    open(element);
  };
  const pointerOf = (event: PointerEvent) => ({
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    x: event.clientX,
    y: event.clientY,
  });
  const onPointerDown = (event: PointerEvent) => press.down(pointerOf(event), event);
  const onPointerMove = (event: PointerEvent) => press.move(pointerOf(event));
  const cancel = () => press.end();
  const onClick = (event: MouseEvent) => {
    if (!press.click()) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const offs = [
    listen(element, {
      contextmenu: onContextMenu,
      keydown: onKeyDown,
      pointerdown: onPointerDown,
      pointermove: onPointerMove,
      pointerup: cancel,
      pointercancel: cancel,
    }),
    listen(element, { click: onClick }, { capture: true }),
  ];
  return () => {
    cancel();
    for (const off of offs) off();
  };
}
