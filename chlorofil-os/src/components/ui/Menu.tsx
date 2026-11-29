import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight } from "lucide-react";
import { useControllerSnapshot } from "@/bindings/react";
import { useLatest, usePointerDownOutside } from "@/components/hooks";
import { cn } from "@/lib/cn";
import {
  menuAnchored,
  menuFitBelow,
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
  workspaceMenuGrid,
  workspaceMenuNextColumn,
} from "@/shell-common/classes";
import {
  anchorMenu,
  captureExit,
  finishExits,
  focusMenuItemAt,
  modalOf,
  placeAtPoint,
} from "@/shell-common/overlays";
import {
  createMenuController,
  initialMenuIndex,
  type MenuCloseReason,
  type MenuItemModel,
} from "@/shell-common/menuController";
import type { IconComponent } from "./IconButton";

/** A key hint: shown right-aligned, and the item's `aria-keyshortcuts`. */
export interface MenuShortcut {
  /** "Ctrl K" / "⌘K". */
  readonly label: string;
  /** "Control+K" / "Meta+K". */
  readonly aria: string;
}

/**
 * An item, separator, group, `note`: a non-focusable line (the save status), or `columns`: entry
 * lists side by side from the `sm` breakpoint, stacked below it (the workspace menu, spec 05-shell
 * §1.2); keyboard order runs down the first column, then the next.
 */
export type MenuEntry =
  | {
      readonly kind: "item";
      readonly key: string;
      readonly label: string;
      readonly icon?: IconComponent;
      /** A second line under the label (`ctx.pick` descriptions). */
      readonly description?: string;
      readonly role?: "menuitem" | "menuitemradio" | "menuitemcheckbox";
      /** Radio / checkbox items. */
      readonly checked?: boolean;
      /** `aria-current="true"` and a check (crumb menus). */
      readonly current?: boolean;
      /** `aria-disabled`, still focusable (DS §2.4.7). */
      readonly disabled?: boolean;
      /** Set: disabled for now, and why (tooltip and `aria-description`, decision 67). */
      readonly disabledReason?: string | null;
      readonly shortcut?: MenuShortcut;
      /**
       * A submenu, named `label`: choosing the item, or Right on it, opens it beside the item
       * instead of running `onSelect`; Left or Escape closes it back to the item, and choosing one
       * of its items closes both menus.
       */
      readonly submenu?: { readonly label: string; readonly entries: readonly MenuEntry[] };
      readonly onSelect: () => void;
    }
  | { readonly kind: "separator"; readonly key: string }
  | {
      readonly kind: "group";
      readonly key: string;
      readonly label: string;
      readonly entries: readonly MenuEntry[];
    }
  | { readonly kind: "note"; readonly key: string; readonly content: ReactNode }
  | {
      readonly kind: "columns";
      readonly key: string;
      readonly columns: readonly (readonly MenuEntry[])[];
    };

/** Under (or above) an element, or at a pointer position (right-click, long-press). */
export type MenuAnchor = HTMLElement | { readonly x: number; readonly y: number };

export type { MenuCloseReason };

/** A group heading inside a menu or listbox (Layout, Recent, Pinned). */
export const MENU_GROUP_LABEL = menuGroupLabel;

type ItemEntry = Extract<MenuEntry, { kind: "item" }>;

const isDisabled = (entry: ItemEntry) => !!entry.disabled || !!entry.disabledReason;

/** The items of `entries` in keyboard order (down a group, down each column in turn). */
function itemsOf(entries: readonly MenuEntry[]): ItemEntry[] {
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

/** The items of `entries` as the menu's controller reads them (shell-common/menuController.ts). */
function itemModels(entries: readonly MenuEntry[]): MenuItemModel[] {
  return itemsOf(entries).map((entry) => ({
    key: entry.key,
    label: entry.label,
    disabled: isDisabled(entry),
    submenu: entry.submenu !== undefined,
    ...(entry.current ? { current: true } : {}),
    select: entry.onSelect,
  }));
}

/** The item keyed `key` in `entries`. */
function findItem(entries: readonly MenuEntry[], key: string): ItemEntry | undefined {
  return itemsOf(entries).find((entry) => entry.key === key);
}

/** Marks a submenu with its parent menu's id: the parent's pointer-down check counts it inside. */
const SUBMENU_ATTR = "data-submenu-of";

/** Marks every open menu, so other "outside" checks (the panel, the peek) can skip it. */
export const MENU_POPUP_ATTR = "data-menu-popup";

/** `popover="manual"`, an attribute React's types do not list yet. */
const MANUAL_POPOVER: Readonly<Record<string, string>> = { popover: "manual" };

interface MenuProps {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  readonly anchor: MenuAnchor;
  /** Element placement: under the anchor, start- or end-aligned. */
  readonly align?: "start" | "end" | undefined;
  readonly initialFocus?: "first" | "last";
  /** Focused on open instead: the item with this key (the picked value, spec 03-views §1.7). */
  readonly initialKey?: string | undefined;
  readonly describedBy?: string | undefined;
  /** The popup's max-height utility; default 60vh (spec 05-shell §3). */
  readonly heightClass?: string | undefined;
  /**
   * Under an element: as tall as the room below it allows (`menuFitBelow`) instead of
   * `heightClass`, so a long menu opens whole (the workspace menu, spec 05-shell §1.2).
   */
  readonly fitBelow?: boolean | undefined;
  /** Never "outside": the opener, whose own click toggles the menu. */
  readonly opener: HTMLElement | null;
  /** Called with the reason; the menu is unmounted by its owner. */
  readonly onClose: (reason: MenuCloseReason) => void;
  /**
   * Focus after Escape, and before a chosen item runs (so the item can move it on): the opener
   * by default (spec 05-shell §3 "Focus return").
   */
  readonly returnFocus?: () => void;
  /** Appended last to the popup's classes (spec 05-shell §9; precedence: `cn`). */
  readonly className?: string | undefined;
  /** Set on a submenu: its parent menu's id; placed beside `anchor` (the item), Left closes it. */
  readonly submenuOf?: string | undefined;
}

/**
 * A menu (WAI-ARIA APG menu pattern, spec 05-shell §3.2): the card menu, the workspace menu and
 * the crumb menus. A manual popover in the top layer (decision 184), portalled to `<body>`, or into
 * the open modal dialog holding its anchor (`modalOf`): under an element by CSS anchor positioning
 * (`menuAnchored`: flips above near the viewport's bottom and to the other side near its edge),
 * at a pointer by coordinates clamped 8px inside the viewport; at most 60vh tall, then scrolls. It
 * fades in, and on close leaves an exit copy that fades out (shell-common/overlays.ts); opening
 * removes any copy still fading.
 * Up/Down wrap, Home/End, type-ahead, Enter/Space choose and close, Escape closes and is consumed
 * (spec 05-shell §2.4 rule 3), Tab closes and moves on, a pointer-down outside closes and is not
 * swallowed. An item with a `submenu` opens it as a nested `Menu` beside the item (Enter, Space,
 * Right, a click); a pointer move onto another item or a keyboard move in this menu closes it.
 */
export function Menu({
  id,
  label,
  entries,
  anchor,
  align = "start",
  initialFocus = "first",
  initialKey,
  describedBy,
  heightClass = "max-h-[60vh]",
  fitBelow = false,
  opener,
  onClose,
  returnFocus,
  className,
  submenuOf,
}: MenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const latest = useLatest({ entries, opener, onClose, returnFocus });

  const elements = () => [
    ...(menuRef.current?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? []),
  ];
  const [controller] = useState(() =>
    createMenuController({
      items: () => itemModels(latest.current.entries),
      side: submenuOf !== undefined,
      page: {
        focused: () => elements().findIndex((el) => el === document.activeElement),
        focus: (index) => elements()[index]?.focus(),
        focusSubmenu: () =>
          document
            .querySelector<HTMLElement>(`[${SUBMENU_ATTR}="${id}"] [data-menu-item]`)
            ?.focus({ preventScroll: true }),
        returnFocus: () => {
          const { returnFocus: back, opener: own } = latest.current;
          if (back) back();
          else own?.focus();
        },
        tabOut: () => latest.current.opener?.focus(),
      },
      onClose: (reason) => latest.current.onClose(reason),
    }),
  );
  const { submenu } = useControllerSnapshot(controller);
  const subEntry = submenu === null ? undefined : findItem(entries, submenu);
  const subItem =
    submenu === null
      ? null
      : (menuRef.current?.querySelector<HTMLElement>(`[data-menu-key="${CSS.escape(submenu)}"]`) ??
        null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    finishExits();
    if (!menu.matches(":popover-open")) menu.showPopover();
    return () => {
      const play = captureExit(menu, true);
      if (menu.matches(":popover-open")) menu.hidePopover();
      queueMicrotask(() => {
        if (!menu.isConnected) play?.();
      });
    };
  }, []);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    if (anchor instanceof HTMLElement) return anchorMenu(menu, anchor);
    placeAtPoint(menu, anchor);
    return undefined;
  }, [anchor]);
  useLayoutEffect(() => {
    const at = initialMenuIndex(itemModels(latest.current.entries), { initialKey, initialFocus });
    (elements()[at] ?? menuRef.current)?.focus({ preventScroll: true });
  }, [initialFocus, initialKey, latest]);

  usePointerDownOutside(
    true,
    (target) =>
      !!menuRef.current?.contains(target) ||
      !!opener?.contains(target) ||
      (target instanceof Element && !!target.closest(`[${SUBMENU_ATTR}="${id}"]`)),
    () => controller.close("outside"),
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.target instanceof Node) || !menuRef.current?.contains(e.target)) {
      if (e.key === "Tab") controller.close("tab");
      return;
    }
    if (!controller.key(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const onPointerMove = (target: EventTarget) => {
    focusMenuItemAt(target);
    if (!(target instanceof Element) || !menuRef.current?.contains(target)) return;
    const item = target.closest<HTMLElement>("[data-menu-item]");
    if (item) controller.hover(elements().indexOf(item));
  };

  const renderEntries = (list: readonly MenuEntry[]): ReactNode =>
    list.map((entry) => {
      switch (entry.kind) {
        case "separator":
          return <div key={entry.key} role="separator" className={menuSeparator} />;
        case "note":
          return (
            <div key={entry.key} role="presentation" className={menuNote}>
              {entry.content}
            </div>
          );
        case "group":
          return (
            <div key={entry.key} role="group" aria-label={entry.label}>
              <div role="presentation" className={MENU_GROUP_LABEL}>
                {entry.label}
              </div>
              {renderEntries(entry.entries)}
            </div>
          );
        case "item":
          return (
            <MenuItem
              key={entry.key}
              entry={entry}
              expanded={submenu === entry.key}
              onChoose={(item) => controller.choose(elements().indexOf(item))}
            />
          );
        case "columns":
          return (
            <div key={entry.key} role="none" className={workspaceMenuGrid}>
              {entry.columns.map((column, i) => (
                <div
                  key={i}
                  role="none"
                  className={cn("min-w-0", i > 0 && workspaceMenuNextColumn)}
                >
                  {renderEntries(column)}
                </div>
              ))}
            </div>
          );
      }
    });

  return createPortal(
    <div
      ref={menuRef}
      id={id}
      role="menu"
      aria-label={label}
      aria-describedby={describedBy}
      tabIndex={-1}
      {...{
        [MENU_POPUP_ATTR]: "",
        ...(submenuOf ? { [SUBMENU_ATTR]: submenuOf } : {}),
        ...MANUAL_POPOVER,
      }}
      onKeyDown={onKeyDown}
      onPointerMove={(e) => onPointerMove(e.target)}
      className={cn(
        menuPopup,
        anchor instanceof HTMLElement && (submenuOf ? menuSubmenu : menuAnchored(align)),
        fitBelow && anchor instanceof HTMLElement ? menuFitBelow : heightClass,
        className,
      )}
    >
      {renderEntries(entries)}
      {subEntry?.submenu && subItem ? (
        <Menu
          id={`${id}-${subEntry.key}`}
          label={subEntry.submenu.label}
          entries={subEntry.submenu.entries.map((entry) =>
            entry.kind === "item" && !entry.submenu
              ? { ...entry, onSelect: () => controller.select(entry.onSelect) }
              : entry,
          )}
          anchor={subItem}
          submenuOf={id}
          heightClass={heightClass}
          opener={subItem}
          onClose={controller.closeSubmenu}
          returnFocus={() => subItem.focus({ preventScroll: true })}
        />
      ) : null}
    </div>,
    portalHost(anchor),
  );
}

/**
 * Where a menu mounts: the open modal dialog that holds its anchor (so the dialog's top layer
 * keeps it above), else the shell root, which carries the shell's CSS custom properties (the
 * motion scale, decision 207; the drag opacities); the menu is a top-layer popover, so no
 * ancestor clips it. The page body only without a shell root.
 */
function portalHost(anchor: unknown): Element {
  const own = anchor instanceof HTMLElement ? anchor : null;
  return (
    (own ? (modalOf(own) ?? own.closest("[data-shell-layout]")) : null) ??
    document.querySelector("[data-shell-layout]") ??
    document.body
  );
}

function MenuItem({
  entry,
  expanded,
  onChoose,
}: {
  entry: ItemEntry;
  expanded: boolean;
  onChoose: (item: HTMLElement) => void;
}) {
  const { role = "menuitem", icon: Icon, label, description, checked, current, shortcut } = entry;
  const disabled = isDisabled(entry);
  const why = entry.disabledReason ?? undefined;
  const checkable = role !== "menuitem";
  return (
    <button
      type="button"
      role={role}
      tabIndex={-1}
      data-menu-item=""
      data-menu-key={entry.key}
      data-label={label}
      aria-checked={checkable ? !!checked : undefined}
      aria-current={current ? "true" : undefined}
      aria-haspopup={entry.submenu ? "menu" : undefined}
      aria-expanded={entry.submenu ? expanded : undefined}
      aria-disabled={disabled ? "true" : undefined}
      aria-description={why}
      title={why}
      aria-keyshortcuts={shortcut?.aria}
      onClick={(e) => onChoose(e.currentTarget)}
      className={cn(menuItem, menuItemTone(disabled))}
    >
      {Icon ? <Icon size={16} aria-hidden="true" className={menuItemIcon} /> : null}
      {description ? (
        <span className={menuItemLabel}>
          {label}
          <span className={menuItemDescription}>{description}</span>
        </span>
      ) : (
        <span className={menuItemLabel}>{label}</span>
      )}
      {shortcut ? (
        <span aria-hidden="true" className={menuItemHint(disabled)}>
          {shortcut.label}
        </span>
      ) : null}
      {checked || current ? <Check size={14} aria-hidden="true" className={menuItemCheck} /> : null}
      {entry.submenu ? (
        <ChevronRight size={14} aria-hidden="true" className={menuItemChevron} />
      ) : null}
    </button>
  );
}

/** What a menu button's trigger element must carry (APG menu button). */
export interface MenuTriggerProps {
  readonly ref: RefObject<HTMLButtonElement>;
  readonly "aria-haspopup": "menu";
  readonly "aria-expanded": boolean;
  readonly "aria-controls": string | undefined;
  readonly onClick: () => void;
  readonly onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
}

interface MenuButtonProps {
  /** The menu's accessible name. */
  readonly menuLabel: string;
  /** Built only while the menu is open. */
  readonly entries: () => readonly MenuEntry[];
  readonly align?: "start" | "end";
  readonly describedBy?: string;
  readonly heightClass?: string;
  /** The popup's `fitBelow`. */
  readonly fitBelow?: boolean;
  /** Appended last to the popup's classes. */
  readonly className?: string;
  /**
   * Runs when a click or Down / Up would open the menu; true = it acted instead and the menu stays
   * closed (Plus with one addable type adds it directly, spec 05-shell §4.2).
   */
  readonly activate?: () => boolean;
  /** Renders the trigger; spread the props onto a `<button>` (or `IconButton`). */
  readonly children: (trigger: MenuTriggerProps) => ReactNode;
}

/**
 * Menu button (APG): Enter, Space or Down opens the menu on its first item, Up on its last; a
 * click toggles it, unless `activate` acts instead. Closing without choosing returns focus to the
 * button.
 */
export function MenuButton({
  menuLabel,
  entries,
  align,
  describedBy,
  heightClass,
  fitBelow,
  className,
  activate,
  children,
}: MenuButtonProps) {
  const [open, setOpen] = useState<"first" | "last" | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const trigger: MenuTriggerProps = {
    ref: buttonRef,
    "aria-haspopup": "menu",
    "aria-expanded": open !== null,
    "aria-controls": open ? menuId : undefined,
    onClick: () => {
      if (open) setOpen(null);
      else if (!activate?.()) setOpen("first");
    },
    onKeyDown: (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      if (!activate?.()) setOpen(e.key === "ArrowDown" ? "first" : "last");
    },
  };
  return (
    <>
      {children(trigger)}
      {open && buttonRef.current ? (
        <Menu
          id={menuId}
          label={menuLabel}
          entries={entries()}
          anchor={buttonRef.current}
          align={align}
          initialFocus={open}
          describedBy={describedBy}
          heightClass={heightClass}
          fitBelow={fitBelow}
          className={className}
          opener={buttonRef.current}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
