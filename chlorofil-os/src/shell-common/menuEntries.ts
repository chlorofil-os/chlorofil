/**
 * The menu entries a native shell draws (spec 05-shell §3.2, 10-shell-conformance §3.5; decision
 * 240): items, separators, groups, the save status line and columns; the items in keyboard order
 * and as the menus' controller reads them (shell-common/menuController.ts), a card menu entry of
 * the shared model as drawn, where a menu mounts (the modal dialog holding its anchor, else the
 * shell root) and fresh menu ids. Framework-free; the Vue and Svelte shells' menus render them.
 */
import type { IconRef } from "@/core";
import { modKeyHint, modKeyShortcut } from "@/lib/dom";
import type { CardMenuEntry } from "./cardMenu";
import type { MenuItemModel } from "./menuController";
import { modalOf } from "./overlays";

/** A key hint: shown right-aligned, and the item's `aria-keyshortcuts`. */
export interface MenuShortcut {
  readonly label: string;
  readonly aria: string;
}

/** A menu item (`menuitem`, `menuitemradio` or `menuitemcheckbox`). */
export interface MenuItemEntry {
  readonly kind: "item";
  readonly key: string;
  readonly label: string;
  readonly icon?: IconRef | undefined;
  /** A second line under the label. */
  readonly description?: string | undefined;
  readonly role?: "menuitem" | "menuitemradio" | "menuitemcheckbox" | undefined;
  readonly checked?: boolean | undefined;
  /** `aria-current="true"` and a check (crumb menus). */
  readonly current?: boolean | undefined;
  /** `aria-disabled`, still focusable (DS §2.4.7). */
  readonly disabled?: boolean | undefined;
  /** Set: disabled for now, and why (decision 67). */
  readonly disabledReason?: string | null | undefined;
  readonly shortcut?: MenuShortcut | undefined;
  /** A submenu, named `label`, opened beside the item instead of running `onSelect`. */
  readonly submenu?: { readonly label: string; readonly entries: readonly MenuEntry[] } | undefined;
  readonly onSelect: () => void;
}

/**
 * An item, a separator, a labelled group, the save status line (`status`, non-focusable), or
 * `columns`: entry lists side by side from the `sm` breakpoint (the workspace menu, spec 05-shell
 * §1.3); keyboard order runs down the first column, then the next.
 */
export type MenuEntry =
  | MenuItemEntry
  | { readonly kind: "separator"; readonly key: string }
  | {
      readonly kind: "group";
      readonly key: string;
      readonly label: string;
      readonly entries: readonly MenuEntry[];
    }
  | {
      readonly kind: "status";
      readonly key: string;
      /** The status line's id, the menu's `aria-describedby`. */
      readonly id: string;
      readonly text: string;
      readonly icon: IconRef;
      /** A problem (an error, conflicts): the icon in `primary`. */
      readonly alert: boolean;
    }
  | {
      readonly kind: "columns";
      readonly key: string;
      readonly columns: readonly (readonly MenuEntry[])[];
    };

/** Under (or beside) an element, or at a pointer position (right-click, long-press). */
export type MenuAnchor = HTMLElement | { readonly x: number; readonly y: number };

/** Marks a submenu with its parent menu's id: the parent's press-outside check counts it inside. */
export const SUBMENU_ATTR = "data-submenu-of";

/** The open card menu's element id, for its button's `aria-controls`. */
export const CARD_MENU_ID = "chlorofil-card-menu";

/** Marks every open menu, so other "outside" checks (the panel, the peek) can skip it. */
export const MENU_POPUP_ATTR = "data-menu-popup";

/** The items of `entries` in keyboard order (down a group, down each column in turn). */
export function itemsOf(entries: readonly MenuEntry[]): MenuItemEntry[] {
  return entries.flatMap((entry) => {
    switch (entry.kind) {
      case "item":
        return [entry];
      case "group":
        return itemsOf(entry.entries);
      case "columns":
        return entry.columns.flatMap(itemsOf);
      default:
        return [];
    }
  });
}

/** An item is disabled, with or without a reason. */
export const isDisabled = (entry: MenuItemEntry): boolean =>
  !!entry.disabled || !!entry.disabledReason;

/** The items of `entries` as the menu's controller reads them. */
export function itemModels(entries: readonly MenuEntry[]): MenuItemModel[] {
  return itemsOf(entries).map((entry) => ({
    key: entry.key,
    label: entry.label,
    disabled: isDisabled(entry),
    submenu: entry.submenu !== undefined,
    ...(entry.current ? { current: true } : {}),
    select: entry.onSelect,
  }));
}

/** The Ctrl/Cmd chord of `key` as a menu item's hint. */
export function modShortcut(key: string): MenuShortcut {
  return { label: modKeyHint(key), aria: modKeyShortcut(key) };
}

/** A card menu entry of the shared model (shell-common/cardMenu.ts) as the menu draws it. */
export function cardMenuEntry(entry: CardMenuEntry): MenuEntry {
  if (entry.kind === "separator") return entry;
  const { icon, iconRef, modKey, destructive: _destructive, submenu, ...item } = entry;
  const shown = iconRef ?? (icon ? { name: icon } : undefined);
  return {
    ...item,
    icon: shown,
    ...(modKey ? { shortcut: modShortcut(modKey) } : {}),
    ...(submenu
      ? { submenu: { label: submenu.label, entries: submenu.entries.map(cardMenuEntry) } }
      : {}),
  };
}

/**
 * Where a menu mounts: the open modal dialog that holds its anchor (its top layer keeps the menu
 * above), else the shell root, which carries the shell's custom properties; the page body only
 * without a shell root.
 */
export function menuHost(anchor: MenuAnchor): HTMLElement {
  const own = anchor instanceof HTMLElement ? anchor : null;
  return (
    (own ? (modalOf(own) ?? own.closest<HTMLElement>("[data-shell-layout]")) : null) ??
    document.querySelector<HTMLElement>("[data-shell-layout]") ??
    document.body
  );
}

let menus = 0;

/** A fresh element id for a menu popup. */
export function menuId(): string {
  menus += 1;
  return `chlorofil-menu-${String(menus)}`;
}
