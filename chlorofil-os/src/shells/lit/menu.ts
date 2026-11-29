/**
 * The Lit shell's menus (spec 05-shell §3.2, 10-shell-conformance §3.5), as the Solid shell's
 * menu.ts, `PopupMenu` and `MenuEntries`: `<chlorofil-lit-menu>`, one open menu (WAI-ARIA APG
 * menu pattern) on the menus' controller (shell-common/menuController.ts: keys, choosing, the
 * submenu, where focus goes), a `role="menu"` manual popover in the top layer (decision 184)
 * under its anchor by CSS anchor positioning or at the pointer, at most 60vh tall unless
 * `fitBelow`, its entries (items with their role, `aria-checked`, `aria-current`, a refused
 * item's `aria-disabled` with the reason as `aria-description` and tooltip, `aria-keyshortcuts`, a
 * submenu's `aria-haspopup` and `aria-expanded`; separators, labelled groups, the workspace menu's
 * columns and save status line) kept by key. A menu takes its props once, when it connects
 * (closing clears the state an owner draws it from before focus returns); only
 * `entries` is read live. `popupMenu` renders one moved into the shell root or the modal holding
 * its anchor (`menuHost`, element.ts `movedInto`), whose clearing leaves an exit copy that fades
 * out. A press outside it (not on its opener or its submenu) closes it. `MenuButton` is a menu
 * button's state (APG), a reactive controller of its owner.
 */
import {
  html,
  nothing,
  type PropertyDeclarations,
  type ReactiveController,
  type ReactiveControllerHost,
  type TemplateResult,
} from "lit";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import { ControllerState } from "@/bindings/lit";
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
  menuSyncStatus,
  workspaceMenuGrid,
  workspaceMenuNextColumn,
} from "@/shell-common/classes";
import type { IconResolver } from "@/shell-common/dom";
import {
  createMenuController,
  initialMenuIndex,
  type MenuCloseReason,
  type MenuController,
} from "@/shell-common/menuController";
import {
  isDisabled,
  itemModels,
  itemsOf,
  MENU_POPUP_ATTR,
  type MenuAnchor,
  type MenuEntry,
  menuHost,
  menuId,
  type MenuItemEntry,
  SUBMENU_ATTR,
} from "@/shell-common/menuEntries";
import {
  anchorMenu,
  captureExit,
  finishExits,
  focusMenuItemAt,
  placeAtPoint,
} from "@/shell-common/overlays";
import { iconSpan } from "./controls";
import { attrs, movedInto, ShellElement } from "./element";

/** The tag of one open menu. */
export const MENU_TAG = "chlorofil-lit-menu";

/** What a menu takes: everything but `entries` read once, when it connects. */
export interface PopupMenuProps {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  readonly anchor: MenuAnchor;
  readonly align?: "start" | "end" | undefined;
  readonly initialFocus?: "first" | "last" | undefined;
  readonly initialKey?: string | undefined;
  readonly describedBy?: string | undefined;
  readonly heightClass?: string | undefined;
  readonly fitBelow?: boolean | undefined;
  readonly menuClass?: string | undefined;
  readonly submenuOf?: string | undefined;
  /** Never "outside": the opener, whose own click toggles the menu. */
  readonly opener?: HTMLElement | null | undefined;
  /** Focus after Escape and before a chosen item runs; the opener by default. */
  readonly returnFocus?: (() => void) | undefined;
  readonly resolver?: IconResolver | undefined;
  readonly onClose: (reason: MenuCloseReason) => void;
}

/** The open submenu as the menu draws it. */
interface OpenSubmenu {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  readonly item: HTMLElement;
}

const checkable = (entry: MenuItemEntry) => (entry.role ?? "menuitem") !== "menuitem";

/** One menu item. */
function itemTemplate(
  item: MenuItemEntry,
  submenu: string | null,
  resolver: IconResolver | undefined,
): TemplateResult {
  const disabled = isDisabled(item);
  const desc = item.description
    ? html`<span class=${menuItemDescription}>${item.description}</span>`
    : nothing;
  const hint = item.shortcut
    ? html`<span aria-hidden="true" class=${menuItemHint(disabled)}>${item.shortcut.label}</span>`
    : nothing;
  return html`<button
    type="button"
    role=${item.role ?? "menuitem"}
    tabindex="-1"
    data-menu-item=""
    data-menu-key=${item.key}
    data-label=${item.label}
    aria-checked=${checkable(item) ? (item.checked ? "true" : "false") : nothing}
    aria-current=${item.current ? "true" : nothing}
    aria-haspopup=${item.submenu ? "menu" : nothing}
    aria-expanded=${item.submenu ? (submenu === item.key ? "true" : "false") : nothing}
    aria-disabled=${disabled ? "true" : nothing}
    aria-description=${item.disabledReason ?? nothing}
    title=${item.disabledReason ?? nothing}
    aria-keyshortcuts=${item.shortcut?.aria ?? nothing}
    class=${cn(menuItem, menuItemTone(disabled))}
  >
    ${item.icon ? iconSpan(item.icon, 16, menuItemIcon, resolver) : nothing}
    <span class=${menuItemLabel}>${item.label}${desc}</span>${hint}
    ${item.checked === true || item.current === true
      ? iconSpan({ name: "check" }, 14, menuItemCheck, resolver)
      : nothing}
    ${item.submenu ? iconSpan({ name: "chevron-right" }, 14, menuItemChevron, resolver) : nothing}
  </button>`;
}

/** A menu's entries, each kept by its key. */
export function menuEntries(
  entries: readonly MenuEntry[],
  submenu: string | null,
  resolver: IconResolver | undefined,
): unknown {
  return repeat(
    entries,
    (entry) => entry.key,
    (entry): TemplateResult => {
      switch (entry.kind) {
        case "separator":
          return html`<div role="separator" class=${menuSeparator}></div>`;
        case "status":
          return html`<div role="presentation" class=${menuNote}>
            <div id=${entry.id} class=${menuSyncStatus}>
              ${iconSpan(entry.icon, 14, cn("shrink-0", entry.alert && "text-primary"), resolver)}
              ${entry.text}
            </div>
          </div>`;
        case "group":
          return html`<div role="group" aria-label=${entry.label}>
            <div role="presentation" class=${menuGroupLabel}>${entry.label}</div>
            ${menuEntries(entry.entries, submenu, resolver)}
          </div>`;
        case "columns":
          return html`<div role="none" class=${workspaceMenuGrid}>
            ${entry.columns.map(
              (column, i) =>
                html`<div role="none" class=${cn("min-w-0", i > 0 && workspaceMenuNextColumn)}>
                  ${menuEntries(column, submenu, resolver)}
                </div>`,
            )}
          </div>`;
        case "item":
          return itemTemplate(entry, submenu, resolver);
      }
    },
  );
}

/** The exit copy of the menu directly in a moved wrapper, taken while it is on the page. */
const leaveMenu = (el: Element) => el.querySelector<LitPopupMenu>(`:scope > ${MENU_TAG}`)?.leave();

/**
 * A menu moved into the modal holding its anchor, else the shell root (`menuHost`); the menu is
 * its own template, so its props are set before it connects in the moved wrapper.
 */
export function popupMenu(props: PopupMenuProps): TemplateResult {
  return html`<div class="contents">
    <div class="contents" ${movedInto(menuHost(props.anchor), leaveMenu)}>
      ${html`<chlorofil-lit-menu .props=${props}></chlorofil-lit-menu>`}
    </div>
  </div>`;
}

export class LitPopupMenu extends ShellElement {
  static override properties: PropertyDeclarations = {
    props: { attribute: false },
  };

  declare props: PopupMenuProps;
  private source: PopupMenuProps | undefined;
  private controller: MenuController | undefined;
  private submenu: ControllerState<{ readonly submenu: string | null }, string | null> | undefined;
  private unanchor: (() => void) | undefined;
  private shown = false;

  override connectedCallback(): void {
    if (!this.source) {
      const source = { ...this.props };
      this.source = source;
      const controller = createMenuController({
        items: () => itemModels(this.props.entries),
        side: source.submenuOf !== undefined,
        page: {
          focused: () => this.items().findIndex((el) => el === document.activeElement),
          focus: (index) => this.items()[index]?.focus(),
          focusSubmenu: () =>
            document
              .querySelector<HTMLElement>(`[${SUBMENU_ATTR}="${source.id}"] [data-menu-item]`)
              ?.focus({ preventScroll: true }),
          returnFocus: () => {
            if (source.returnFocus) source.returnFocus();
            else source.opener?.focus();
          },
          tabOut: () => source.opener?.focus(),
        },
        onClose: (reason) => {
          source.onClose(reason);
        },
      });
      this.controller = controller;
      this.submenu = new ControllerState(this, controller, (now) => now.submenu);
    }
    super.connectedCallback();
    document.addEventListener("pointerdown", this.onPointerDown, true);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("pointerdown", this.onPointerDown, true);
    this.unanchor?.();
    this.unanchor = undefined;
  }

  private popup(): HTMLElement | null {
    return this.querySelector<HTMLElement>(":scope > [role=menu]");
  }

  private items(): HTMLElement[] {
    return [...(this.popup()?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? [])];
  }

  /**
   * Takes the exit copy and hides the popover; returns the copy's play (element.ts `movedInto`).
   */
  leave(): (() => void) | null {
    const menu = this.popup();
    if (!menu) return null;
    const play = captureExit(menu, true);
    if (menu.matches(":popover-open")) menu.hidePopover();
    return play;
  }

  protected override firstUpdated(): void {
    const menu = this.popup();
    const source = this.source;
    if (!menu || !source || this.shown) return;
    this.shown = true;
    finishExits();
    if (!menu.matches(":popover-open")) menu.showPopover();
    const { anchor } = source;
    if (anchor instanceof HTMLElement) this.unanchor = anchorMenu(menu, anchor);
    else placeAtPoint(menu, anchor);
    const at = initialMenuIndex(itemModels(this.props.entries), {
      initialKey: source.initialKey,
      initialFocus: source.initialFocus ?? "first",
    });
    (this.items()[at] ?? menu).focus({ preventScroll: true });
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    const target = event.target;
    const source = this.source;
    if (!(target instanceof Node) || !source) return;
    if (this.popup()?.contains(target) || source.opener?.contains(target)) return;
    if (target instanceof Element && target.closest(`[${SUBMENU_ATTR}="${source.id}"]`)) return;
    this.controller?.close("outside");
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    const controller = this.controller;
    if (!controller) return;
    if (!(event.target instanceof Node) || !this.popup()?.contains(event.target)) {
      if (event.key === "Tab") controller.close("tab");
      return;
    }
    if (!controller.key(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    const target = event.target;
    focusMenuItemAt(target);
    if (!(target instanceof Element) || !this.popup()?.contains(target)) return;
    const item = target.closest<HTMLElement>("[data-menu-item]");
    if (item) this.controller?.hover(this.items().indexOf(item));
  };

  private readonly onClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const item = target.closest<HTMLElement>("[data-menu-item]");
    if (item && this.popup()?.contains(item)) {
      this.controller?.choose(this.items().indexOf(item));
    }
  };

  /** The open submenu: its item's entries, each choice running through this menu's controller. */
  private openSubmenu(key: string | null, source: PopupMenuProps): OpenSubmenu | null {
    const controller = this.controller;
    if (key === null || !controller) return null;
    const entry = itemsOf(this.props.entries).find((item) => item.key === key);
    const item = this.popup()?.querySelector<HTMLElement>(`[data-menu-key="${CSS.escape(key)}"]`);
    if (!entry?.submenu || !item) return null;
    return {
      id: `${source.id}-${key}`,
      label: entry.submenu.label,
      entries: entry.submenu.entries.map((sub) =>
        sub.kind === "item" && !sub.submenu
          ? {
              ...sub,
              onSelect: () => {
                controller.select(sub.onSelect);
              },
            }
          : sub,
      ),
      item,
    };
  }

  protected override render(): TemplateResult | typeof nothing {
    const source = this.source;
    const controller = this.controller;
    if (!source || !controller) return nothing;
    const submenu = this.submenu?.value ?? null;
    const anchored = source.anchor instanceof HTMLElement;
    const heightClass = source.heightClass ?? "max-h-[60vh]";
    const popupClass = cn(
      menuPopup,
      anchored && (source.submenuOf ? menuSubmenu : menuAnchored(source.align ?? "start")),
      source.fitBelow && anchored ? menuFitBelow : heightClass,
      source.menuClass,
    );
    const marks = {
      [MENU_POPUP_ATTR]: "",
      ...(source.submenuOf ? { [SUBMENU_ATTR]: source.submenuOf } : {}),
    };
    const open = this.openSubmenu(submenu, source);
    return html`<div
        id=${source.id}
        role="menu"
        aria-label=${source.label}
        aria-describedby=${source.describedBy ?? nothing}
        tabindex="-1"
        popover="manual"
        ${attrs(marks)}
        class=${popupClass}
        @keydown=${this.onKeyDown}
        @pointermove=${this.onPointerMove}
        @click=${this.onClick}
      >
        ${menuEntries(this.props.entries, submenu, source.resolver)}
      </div>
      ${open
        ? keyed(
            open.id,
            popupMenu({
              id: open.id,
              label: open.label,
              entries: open.entries,
              anchor: open.item,
              submenuOf: source.id,
              heightClass,
              opener: open.item,
              returnFocus: () => {
                open.item.focus({ preventScroll: true });
              },
              resolver: source.resolver,
              onClose: () => {
                controller.closeSubmenu();
              },
            }),
          )
        : nothing}`;
  }
}

/**
 * A menu button (APG) as a reactive controller of its owner: Enter, Space or Down open its menu
 * on the first item, Up on the last; a click toggles it, unless `activate` acts instead (true:
 * Plus with one addable type adds it, spec 05-shell §4.2). Each opening is a new `session` (the
 * owner keys its menu by it). Closing without choosing returns focus to the button.
 */
export class MenuButton implements ReactiveController {
  /** The opened menu's initial focus, or null while it is closed. */
  open: "first" | "last" | null = null;
  /** The button the open menu hangs from. */
  opener: HTMLElement | null = null;
  session = 0;
  readonly id = menuId();
  private readonly host: ReactiveControllerHost;
  private readonly activate: (() => boolean) | undefined;

  constructor(host: ReactiveControllerHost, activate?: () => boolean) {
    this.host = host;
    this.activate = activate;
    host.addController(this);
  }

  hostConnected(): void {
    return;
  }

  /** The trigger's ARIA (APG menu button). */
  aria(): Record<string, string | undefined> {
    return {
      "aria-haspopup": "menu",
      "aria-expanded": this.open ? "true" : "false",
      "aria-controls": this.open ? this.id : undefined,
    };
  }

  /** The open menu's focus and opener, or null. */
  opened(): { readonly focus: "first" | "last"; readonly opener: HTMLElement } | null {
    return this.open && this.opener ? { focus: this.open, opener: this.opener } : null;
  }

  private show(event: Event, focus: "first" | "last"): void {
    const target = event.currentTarget;
    if (target instanceof HTMLElement) this.opener = target;
    if (this.activate?.()) return;
    this.open = focus;
    this.session += 1;
    this.host.requestUpdate();
  }

  readonly onClick = (event: MouseEvent): void => {
    event.stopPropagation();
    if (this.open) this.close();
    else this.show(event, "first");
  };

  readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    this.show(event, event.key === "ArrowDown" ? "first" : "last");
  };

  readonly close = (): void => {
    this.open = null;
    this.host.requestUpdate();
  };
}
