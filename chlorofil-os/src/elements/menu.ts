/**
 * The Web Components shell's one menu (spec 05-shell §3.2, WAI-ARIA APG menu pattern), as the
 * React shell's `Menu`, for the card menu, Plus and the crumb menus (`openListMenu`): items
 * (`menuitem`, `menuitemcheckbox`), separators, disabled items that stay focusable with their
 * reason as tooltip and `aria-description` (decision 67), right-aligned shortcut hints with
 * `aria-keyshortcuts`. In the top layer (a manual `popover`, decision 184), so a tile's clipping
 * and containment do not cut it; under the opener by CSS anchor positioning (`menuAnchored`,
 * end-aligned by default; flipped above near the viewport's bottom and to the other side near its
 * edge), or at the pointer by coordinates clamped 8px inside the viewport; at most 60vh tall, then
 * scrolls. It fades in, and on close leaves an exit copy that fades out (shell-common/overlays.ts).
 * Up/Down wrap, Home/End, type-ahead, Enter/Space choose and close, Escape closes and is consumed
 * (spec 05-shell §2.4 rule 3), Tab closes and moves on, a pointer-down outside closes it and is not
 * swallowed. Also the context-menu entry points of an element (right-click, Shift+F10 /
 * ContextMenu, long-press). An item with a `submenu` opens it beside the item (Enter, Space, Right,
 * a click): Left or Escape closes it back to the item, Tab closes both, choosing one of its items
 * closes both, and a pointer move onto another item or a keyboard move in the parent closes it.
 */
import type { IconRef } from "@/core";
import { cn } from "@/lib/cn";
import { isContextMenuKey, modKeyHint, modKeyShortcut } from "@/lib/dom";
import {
  menuAnchored,
  menuItem,
  menuItemCheck,
  menuItemChevron,
  menuItemDescription,
  menuItemHint,
  menuItemIcon,
  menuItemLabel,
  menuItemTone,
  menuPopup,
  menuSeparator,
  menuSubmenu,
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
import { h, iconElement, type IconResolver } from "@/shell-common/dom";
import {
  createLongPress,
  createMenuController,
  initialMenuIndex,
  type MenuItemModel,
} from "@/shell-common/menuController";

/** One menu entry; `disabledReason` set = disabled for now, with that reason. */
export type PopupEntry =
  | {
      readonly kind: "item";
      readonly key: string;
      readonly label: string;
      /** A lucide icon name the host's resolver draws, or an icon reference (a card type's). */
      readonly icon?: string | IconRef;
      readonly role?: "menuitem" | "menuitemcheckbox" | "menuitemradio";
      readonly checked?: boolean;
      /**
       * The item on the current path (a crumb menu, spec 05-shell §2.2): `aria-current`, a check,
       * focused.
       */
      readonly current?: boolean;
      /** The key of a Ctrl/Cmd chord shown as the item's hint. */
      readonly modKey?: string;
      /** A second line under the label (`ctx.pick` descriptions). */
      readonly description?: string;
      /** Disabled without a reason (a `ctx.pick` item). */
      readonly disabled?: boolean;
      readonly disabledReason?: string | null;
      /** A submenu, named `label`, opened beside the item instead of running `onSelect`. */
      readonly submenu?: { readonly label: string; readonly entries: readonly PopupEntry[] };
      readonly onSelect: () => void;
    }
  | { readonly kind: "separator"; readonly key: string };

/** Under an element (end-aligned), or at a pointer position. */
export type PopupAnchor = HTMLElement | { readonly x: number; readonly y: number };

export interface PopupMenuOptions {
  readonly id?: string;
  readonly label: string;
  readonly entries: readonly PopupEntry[];
  readonly anchor: PopupAnchor;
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

/** An open menu: closes it without moving focus; `element` its popup. */
export interface PopupMenu {
  readonly close: () => void;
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

/**
 * The item element of `entry` (shell-common's menu classes, as the React shell's `MenuItem`):
 * icon, label, Ctrl/Cmd hint, and the check at the right end of a checked or current item.
 */
export function itemElement(
  entry: Extract<PopupEntry, { kind: "item" }>,
  resolver: IconResolver | undefined,
): HTMLButtonElement {
  const role = entry.role ?? "menuitem";
  const why = entry.disabledReason ?? null;
  const disabled = why !== null || entry.disabled === true;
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
      "aria-keyshortcuts": entry.modKey ? modKeyShortcut(entry.modKey) : null,
      class: cn(menuItem, menuItemTone(disabled)),
    },
    entry.icon
      ? iconElement(
          typeof entry.icon === "string" ? { name: entry.icon } : entry.icon,
          resolver,
          16,
          menuItemIcon,
        )
      : null,
    h(
      "span",
      { class: menuItemLabel },
      entry.label,
      entry.description ? h("span", { class: menuItemDescription }, entry.description) : null,
    ),
    entry.modKey
      ? h(
          "span",
          { "aria-hidden": "true", class: menuItemHint(disabled) },
          modKeyHint(entry.modKey),
        )
      : null,
    entry.checked || entry.current
      ? iconElement({ name: "check" }, resolver, 14, menuItemCheck)
      : null,
    entry.submenu ? iconElement({ name: "chevron-right" }, resolver, 14, menuItemChevron) : null,
  );
}

/** The menus `openPopupMenu` has open, wherever they were appended. */
const openPopups = new Set<HTMLElement>();

/** Whether a menu of `openPopupMenu` is open (the hover peek waits, spec 05-shell §2.3). */
export function popupMenuOpen(): boolean {
  return openPopups.size > 0;
}

/** Opens a menu; it removes itself when it closes. */
export function openPopupMenu(options: PopupMenuOptions): PopupMenu {
  const { entries, anchor, opener, host, resolver } = options;
  const side = options.onSubmenuTab !== undefined;
  const popup = h("div", {
    id: options.id,
    role: "menu",
    "aria-label": options.label,
    tabindex: -1,
    popover: "manual",
    "data-menu-popup": "",
    class: cn(
      menuPopup,
      anchor instanceof HTMLElement && (side ? menuSubmenu : menuAnchored(options.align ?? "end")),
      options.heightClass ?? "max-h-[60vh]",
    ),
  });
  const buttons: HTMLElement[] = [];
  const models: MenuItemModel[] = [];
  for (const entry of entries) {
    if (entry.kind === "separator") {
      popup.append(h("div", { role: "separator", class: menuSeparator }));
      continue;
    }
    const button = itemElement(entry, resolver);
    const index = buttons.length;
    buttons.push(button);
    models.push({
      key: entry.key,
      label: entry.label,
      disabled: !!entry.disabledReason || entry.disabled === true,
      submenu: entry.submenu !== undefined,
      ...(entry.current ? { current: true } : {}),
      select: entry.onSelect,
    });
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      controller.choose(index);
    });
    popup.append(button);
  }
  let open = true;
  let release = (): void => undefined;
  let sub: { readonly key: string; readonly menu: PopupMenu } | null = null;
  let keyTarget: EventTarget | undefined;
  const focusBack = () => {
    if (options.returnFocus) options.returnFocus();
    else opener.focus();
  };
  const controller = createMenuController({
    items: () => models,
    side,
    page: {
      focused: () => buttons.findIndex((el) => el === keyTarget),
      focus: (index) => buttons[index]?.focus(),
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
    const index = models.findIndex((model) => model.key === key);
    const button = buttons[index];
    const entry = entries.find((one) => one.kind === "item" && one.key === key);
    if (!button || entry?.kind !== "item" || !entry.submenu) return;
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
    const item = event.target instanceof Element ? event.target.closest("[data-menu-item]") : null;
    if (item instanceof HTMLElement) controller.hover(buttons.indexOf(item));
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
  const first = buttons[initialMenuIndex(models, options)];
  (first ?? popup).focus({ preventScroll: true });
  return { close, element: popup };
}

/** A menu item of `openListMenu`. */
export interface ListMenuItem {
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
  element.addEventListener("contextmenu", onContextMenu);
  element.addEventListener("keydown", onKeyDown);
  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", cancel);
  element.addEventListener("pointercancel", cancel);
  element.addEventListener("click", onClick, true);
  return () => {
    cancel();
    element.removeEventListener("contextmenu", onContextMenu);
    element.removeEventListener("keydown", onKeyDown);
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointermove", onPointerMove);
    element.removeEventListener("pointerup", cancel);
    element.removeEventListener("pointercancel", cancel);
    element.removeEventListener("click", onClick, true);
  };
}
