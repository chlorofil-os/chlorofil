/**
 * The Lit shell's menus: `popupMenu` renders one open menu (`<chlorofil-lit-menu>`) moved into the
 * shell root or the modal holding its anchor, and `MenuButton` is a menu button's state. The rules
 * are shell-common/menuSession.ts. A menu takes its props once, when it connects (closing clears the
 * state an owner draws it from before focus returns); only `entries` is read live.
 */
import {
  html,
  nothing,
  type PropertyDeclarations,
  type ReactiveControllerHost,
  type TemplateResult,
} from "lit";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import { ControllerState } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import {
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
  menuSeparator,
  menuSyncStatus,
  workspaceMenuGrid,
  workspaceMenuNextColumn,
} from "@/shell-common/classes";
import type { Stop } from "@/shell-common/controller";
import type { IconResolver } from "@/shell-common/dom";
import type { MenuCloseReason } from "@/shell-common/menuController";
import {
  isDisabled,
  MENU_POPUP_ATTR,
  type MenuAnchor,
  type MenuEntry,
  menuHost,
  type MenuItemEntry,
  SUBMENU_ATTR,
} from "@/shell-common/menuEntries";
import {
  createMenuButton,
  createMenuSession,
  type MenuButtonController,
  type MenuSession,
  type MenuSource,
} from "@/shell-common/menuSession";
import { captureExit } from "@/shell-common/overlays";
import { iconSpan } from "./controls";
import { attrs, movedInto, ShellElement } from "./element";

/** The tag of one open menu. */
export const MENU_TAG = "chlorofil-lit-menu";

/** What a menu takes: everything but `entries` read once, when it connects. */
interface PopupMenuProps {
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
  private session: MenuSession | undefined;
  private submenu: ControllerState<{ readonly submenu: string | null }, string | null> | undefined;
  private stop: Stop | undefined;

  override connectedCallback(): void {
    if (!this.session) {
      const props = { ...this.props };
      const source: MenuSource = {
        ...props,
        entries: () => this.props.entries,
        align: props.align ?? "start",
        initialFocus: props.initialFocus ?? "first",
        initialKey: props.initialKey,
        heightClass: props.heightClass ?? "max-h-[60vh]",
        fitBelow: props.fitBelow ?? false,
        extraClass: props.menuClass,
        submenuOf: props.submenuOf,
        opener: props.opener ?? null,
        returnFocus: props.returnFocus,
      };
      this.source = props;
      this.session = createMenuSession(
        () => source,
        () => this.popup(),
      );
      this.submenu = new ControllerState(this, this.session.controller, (now) => now.submenu);
    }
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stop?.();
    this.stop = undefined;
  }

  private popup(): HTMLElement | null {
    return this.querySelector<HTMLElement>(":scope > [role=menu]");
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
    this.stop = this.session?.show();
  }

  protected override render(): TemplateResult | typeof nothing {
    const { source, session } = this;
    if (!source || !session) return nothing;
    const submenu = this.submenu?.value ?? null;
    const marks = {
      [MENU_POPUP_ATTR]: "",
      ...(source.submenuOf ? { [SUBMENU_ATTR]: source.submenuOf } : {}),
    };
    const open = session.submenuOf(submenu);
    return html`<div
        id=${source.id}
        role="menu"
        aria-label=${source.label}
        aria-describedby=${source.describedBy ?? nothing}
        tabindex="-1"
        popover="manual"
        ${attrs(marks)}
        class=${session.popupClass}
        @keydown=${session.keydown}
        @pointermove=${session.pointermove}
        @click=${session.click}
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
              heightClass: source.heightClass,
              opener: open.item,
              returnFocus: () => {
                open.item.focus({ preventScroll: true });
              },
              resolver: source.resolver,
              onClose: () => {
                session.controller.closeSubmenu();
              },
            }),
          )
        : nothing}`;
  }
}

/**
 * A menu button (shell-common/menuSession.ts `createMenuButton`) of a Lit host. Each opening is a
 * new `session`: the owner keys its menu by it.
 */
export class MenuButton {
  readonly id: string;
  readonly click: (event: MouseEvent) => void;
  readonly keydown: (event: KeyboardEvent) => void;
  readonly close: () => void;
  private readonly button: MenuButtonController;

  constructor(host: ReactiveControllerHost, activate?: () => boolean) {
    this.button = createMenuButton(activate);
    ({ id: this.id, click: this.click, keydown: this.keydown, close: this.close } = this.button);
    new ControllerState(host, this.button);
  }

  get open(): "first" | "last" | null {
    return this.button.snapshot().open;
  }

  get session(): number {
    return this.button.snapshot().session;
  }

  /** The trigger's ARIA. */
  aria(): Record<string, string | undefined> {
    return this.button.snapshot().aria;
  }

  /** The open menu's focus and opener, or null. */
  opened(): { readonly focus: "first" | "last"; readonly opener: HTMLElement } | null {
    const { open, opener } = this.button.snapshot();
    return open && opener ? { focus: open, opener } : null;
  }
}
