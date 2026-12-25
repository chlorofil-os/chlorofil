/**
 * The menus' controllers (spec 05-shell §3, §3.2, §2.8, plan decisions 222, 229), written once for
 * every shell:
 * - `createMenuController`: one open menu's session (WAI-ARIA APG menu pattern): which submenu is
 *   open, what a key does (Up / Down wrap, Home / End, type-ahead, Enter / Space, Right into a
 *   submenu, Left out of one, Escape, Tab), what choosing an item does, and where focus goes for
 *   each way of closing. A menu's highlight is keyboard focus, so the focused item is the shell's
 *   (`MenuPage`), not a snapshot field.
 * - `createLongPress`: the touch long-press that opens a context menu, as a state machine over
 *   pointer events.
 * - `createCardMenuController`: which card menu is open and for which entry point, the toggle of
 *   an entry point pressed again, and the `ui.cardMenu.open` hook; `cardMenuModel` is what the
 *   open menu lists.
 * Framework-free; the element type of an opener is the shell's (`O`).
 */
import { domTileBreakpoint } from "./tiles";
import { type CardId, selectDockSlot, selectNode } from "@/core";
import {
  bulkMenuEntries,
  type CardMenuActions,
  type CardMenuEntry,
  type CardMenuInput,
  cardMenuEntries,
} from "./cardMenu";
import { callUi, type Controller, createController, type ShellContext } from "./controller";
import { bulkMenuFor } from "./selection";
import { fill, showsCardId } from "./strings";

/** One item of an open menu, in keyboard order, as its controller reads it. */
export interface MenuItemModel {
  readonly key: string;
  /** What type-ahead matches. */
  readonly label: string;
  /** Disabled, with or without a reason: focusable, never chosen. */
  readonly disabled: boolean;
  /** Choosing it opens its submenu instead of running `select`. */
  readonly submenu: boolean;
  /** The item on the current path (a crumb menu): focused on open by default. */
  readonly current?: boolean;
  readonly select: () => void;
}

/** Why a menu closed. */
export type MenuCloseReason = "escape" | "outside" | "tab" | "select";

/** The shell's DOM moves of one menu. */
export interface MenuPage {
  /** The index of the item holding keyboard focus, or -1. */
  readonly focused: () => number;
  readonly focus: (index: number) => void;
  /** Focus to the first item of the open submenu. */
  readonly focusSubmenu: () => void;
  /** Focus after Escape, and before a chosen item runs (the opener by default). */
  readonly returnFocus: () => void;
  /** Focus after Tab closed the menu, before the browser moves it on. */
  readonly tabOut: () => void;
}

export interface MenuOptions {
  /** The items now, in keyboard order; read on every key and choice. */
  readonly items: () => readonly MenuItemModel[];
  /** A submenu: Left closes it back to its item. */
  readonly side?: boolean;
  readonly page: MenuPage;
  /** Takes the menu off the page; focus moves after it. */
  readonly onClose: (reason: MenuCloseReason) => void;
}

export interface MenuSnapshot {
  /** The key of the item whose submenu is open, or null. */
  readonly submenu: string | null;
}

/** The part of a keyboard event a menu reads. */
export interface MenuKey {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
}

export interface MenuController extends Controller<MenuSnapshot> {
  /**
   * A key pressed on the menu. True when the menu consumed it (the shell then prevents the
   * default and stops the event); Tab closes the menu and is not consumed.
   */
  readonly key: (event: MenuKey) => boolean;
  /** The item at `index` chosen (a click, Enter, Space, Right on a submenu's item). */
  readonly choose: (index: number) => void;
  /** Closes the menu for a choice, returns focus, then runs `run` (an item of a submenu). */
  readonly select: (run: () => void) => void;
  /** The pointer moved over the item at `index`: another item's submenu closes. */
  readonly hover: (index: number) => void;
  /** Closes the menu: Escape returns focus, Tab hands it on, a press outside leaves it. */
  readonly close: (reason: Exclude<MenuCloseReason, "select">) => void;
  readonly closeSubmenu: () => void;
}

const NO_SUBMENU: MenuSnapshot = { submenu: null };

/**
 * The index of the item an opening menu focuses: the one keyed `initialKey` when it is there
 * (the picked value, spec 03-views §1.7), else the last or the first as asked, else the current
 * item, else the first; -1 without items (the popup itself takes focus).
 */
export function initialMenuIndex(
  items: readonly Pick<MenuItemModel, "key" | "current">[],
  initial: {
    readonly initialKey?: string | undefined;
    readonly initialFocus?: "first" | "last" | undefined;
  } = {},
): number {
  if (items.length === 0) return -1;
  const { initialKey, initialFocus } = initial;
  const keyed = initialKey === undefined ? -1 : items.findIndex((item) => item.key === initialKey);
  if (keyed >= 0) return keyed;
  if (initialFocus === "last") return items.length - 1;
  if (initialFocus === "first") return 0;
  const current = items.findIndex((item) => item.current === true);
  return current >= 0 ? current : 0;
}

/** One open menu's session; made when the menu opens, dropped when it closes. */
export function createMenuController(options: MenuOptions): MenuController {
  const { page } = options;
  const { controller, state } = createController<MenuSnapshot>(NO_SUBMENU);

  const closeSubmenu = () =>
    state.update((current) => (current.submenu === null ? current : NO_SUBMENU));
  const move = (index: number) => {
    closeSubmenu();
    const count = options.items().length;
    if (count > 0) page.focus(((index % count) + count) % count);
  };
  const select = (run: () => void) => {
    closeSubmenu();
    options.onClose("select");
    page.returnFocus();
    run();
  };
  const choose = (index: number) => {
    const item = options.items()[index];
    if (!item || item.disabled) return;
    if (!item.submenu) {
      select(item.select);
      return;
    }
    if (state.get().submenu === item.key) page.focusSubmenu();
    else state.set({ submenu: item.key });
  };
  const close = (reason: Exclude<MenuCloseReason, "select">) => {
    closeSubmenu();
    options.onClose(reason);
    if (reason === "escape") page.returnFocus();
    else if (reason === "tab") page.tabOut();
  };

  return {
    ...controller,
    key: (event) => {
      const items = options.items();
      const at = page.focused();
      switch (event.key) {
        case "ArrowRight":
          if (!items[at]?.submenu) return false;
          choose(at);
          return true;
        case "ArrowLeft":
          if (!options.side) return false;
          close("escape");
          return true;
        case "ArrowDown":
          move(at + 1);
          return true;
        case "ArrowUp":
          move(at < 0 ? -1 : at - 1);
          return true;
        case "Home":
          move(0);
          return true;
        case "End":
          move(-1);
          return true;
        case "Enter":
        case " ":
          choose(at);
          return true;
        case "Escape":
          close("escape");
          return true;
        case "Tab":
          close("tab");
          return false;
        default: {
          if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) {
            return false;
          }
          const char = event.key.toLowerCase();
          const order = [...items.keys()];
          const next = [...order.slice(at + 1), ...order.slice(0, at + 1)].find((index) =>
            items[index]?.label.toLowerCase().startsWith(char),
          );
          if (next !== undefined) move(next);
          return true;
        }
      }
    },
    choose,
    select,
    hover: (index) => {
      const open = state.get().submenu;
      const item = options.items()[index];
      if (open !== null && item && item.key !== open) closeSubmenu();
    },
    close,
    closeSubmenu,
  };
}

/**
 * A touch or pen pointer held this long, moving less than `SLOP_PX`, is a long-press (spec 05-shell
 * §2.8).
 */
export const HOLD_MS = 500;
export const SLOP_PX = 10;
/** A native `contextmenu` this soon after a touch press is that press's (Android): ignored. */
export const TOUCH_MENU_MS = 1000;

/** Presses already handled by an inner element's long-press (an icon tile in a thumbnail). */
const claimed = new WeakSet();

/** A pointer position in the viewport. */
export interface PressPoint {
  readonly x: number;
  readonly y: number;
}

/** The part of a pointer event a long-press reads. */
export interface PressPointer extends PressPoint {
  readonly pointerId: number;
  readonly pointerType?: string;
}

export interface LongPressOptions {
  /** The press was held: opens the menu at the press point. */
  readonly onLongPress: (at: PressPoint) => void;
  /** The clock, in ms (default `performance.now`). */
  readonly now?: () => number;
}

/** One element's long-press; the shell forwards its pointer, click and `contextmenu` events. */
export interface LongPress {
  /**
   * A pointer went down. `event` is the browser's event object: a press an inner element's
   * long-press already took is left to it.
   */
  readonly down: (pointer: PressPointer, event: object) => void;
  readonly move: (pointer: PressPointer) => void;
  /** The pointer went up or was cancelled; also the dispose. */
  readonly end: () => void;
  /** A click arrived; true when it follows a long-press and is to be swallowed. */
  readonly click: () => boolean;
  /** A native `contextmenu` arrived; true when it is a touch press's own and is to be swallowed. */
  readonly contextMenu: () => boolean;
}

/**
 * Long-press opens a context menu at the press point (spec 05-shell §3, §2.8): a touch or pen
 * pointer held `HOLD_MS` without moving `SLOP_PX`; the click that follows is swallowed, and a
 * native `contextmenu` from the same press is ignored. A mouse press never starts one.
 */
export function createLongPress(options: LongPressOptions): LongPress {
  const now = options.now ?? (() => performance.now());
  let press: (PressPointer & { readonly timer: ReturnType<typeof setTimeout> }) | null = null;
  let fired = false;
  let touchAt = -Infinity;
  const end = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  return {
    down: (pointer, event) => {
      end();
      fired = false;
      if (pointer.pointerType !== "touch" && pointer.pointerType !== "pen") return;
      if (claimed.has(event)) return;
      claimed.add(event);
      touchAt = now();
      const at = { x: pointer.x, y: pointer.y };
      const timer = setTimeout(() => {
        press = null;
        fired = true;
        options.onLongPress(at);
      }, HOLD_MS);
      press = { pointerId: pointer.pointerId, ...at, timer };
    },
    move: (pointer) => {
      if (press?.pointerId !== pointer.pointerId) return;
      if (Math.hypot(pointer.x - press.x, pointer.y - press.y) >= SLOP_PX) end();
    },
    end,
    click: () => {
      if (!fired) return false;
      fired = false;
      return true;
    },
    contextMenu: () => now() - touchAt < TOUCH_MENU_MS,
  };
}

/** An open card menu (spec 05-shell §3): whose, where, and from which entry point. */
export interface CardMenuRequest<O> {
  readonly cardId: CardId;
  /** Focus returns here when the menu closes without a choice. */
  readonly opener: O;
  /** Pointer placement (right-click, long-press); else under the opener, end-aligned. */
  readonly at?: PressPoint;
  /** `button` = the `⋮` (its `aria-expanded` follows); `context` = every other entry point. */
  readonly trigger: "button" | "context";
  /** Opened on a Pinned row: the menu adds Move up / Move down (spec 05-shell §3). */
  readonly pinned?: boolean;
  /** Up on the `⋮` opens on the last item (APG menu button). */
  readonly focusLast?: boolean;
}

export interface CardMenuSnapshot<O> {
  /** The open card menu, or null; a new object for every opening. */
  readonly request: CardMenuRequest<O> | null;
}

export interface CardMenuOptions<O> {
  /**
   * What can anchor the menu of card `id` when no entry point asked for it (`ui.cardMenu.open`
   * from the palette or the assistant): the card's `⋮`, else an element of the card on screen.
   */
  readonly anchor: (id: CardId) => Pick<CardMenuRequest<O>, "opener" | "trigger"> | undefined;
}

export interface CardMenuController<O> extends Controller<CardMenuSnapshot<O>> {
  /**
   * An entry point asks for the card menu: `ui.cardMenu.open`, which shows it for this request;
   * the entry point of the open menu pressed again closes it instead.
   */
  readonly open: (request: CardMenuRequest<O>) => void;
  /**
   * The `ui.cardMenu.open` hook: shows the menu of card `id` for the entry point that just asked,
   * else at `anchor`; false when the card is gone or nothing can anchor it.
   */
  readonly show: (id: CardId) => boolean;
  /** Closes the card menu without moving focus. */
  readonly close: () => void;
}

/** The card menu's controller: one menu at a time for the whole shell. */
export function createCardMenuController<O>(
  shell: Pick<ShellContext, "store" | "registry">,
  options: CardMenuOptions<O>,
): CardMenuController<O> {
  const closed: CardMenuSnapshot<O> = { request: null };
  const { controller, state } = createController<CardMenuSnapshot<O>>(closed);
  let asked: CardMenuRequest<O> | null = null;
  const close = () => state.update((current) => (current.request === null ? current : closed));
  return {
    ...controller,
    open: (request) => {
      const open = state.get().request;
      if (open?.opener === request.opener && open.trigger === request.trigger) {
        close();
        return;
      }
      asked = request;
      void callUi(shell, "ui.cardMenu.open", { cardId: request.cardId });
    },
    show: (id) => {
      const pending = asked;
      asked = null;
      if (!selectNode(shell.store.getState().tree, id)) return false;
      const anchor = pending?.cardId === id ? pending : options.anchor(id);
      if (!anchor) return false;
      state.set({ request: { ...anchor, cardId: id } });
      return true;
    },
    close,
  };
}

/** What an open card menu shows. */
export interface CardMenuModel {
  /** The menu's accessible name. */
  readonly label: string;
  readonly entries: readonly CardMenuEntry[];
  /** The menu of a selection (spec 05-shell §4.10) rather than of one card. */
  readonly bulk: boolean;
}

/**
 * The card menu of `request` (spec 05-shell §3) from the workspace state now: the selection's
 * bulk menu when the card heads one, else the card's items (shell-common/cardMenu.ts); null when
 * the card is gone.
 */
export function cardMenuModel(
  shell: Pick<ShellContext, "store" | "registry" | "config">,
  request: Pick<CardMenuRequest<unknown>, "cardId" | "pinned">,
  input: Pick<CardMenuInput, "watches" | "shareOpens">,
  actions: CardMenuActions,
): CardMenuModel | null {
  const { registry, config } = shell;
  const { strings } = config;
  const state = shell.store.getState();
  const node = selectNode(state.tree, request.cardId);
  if (!node) return null;
  const bulk = bulkMenuFor(state, node.id);
  if (bulk) {
    return {
      label: fill(strings.bulkMenuOf, { n: bulk.length }),
      entries: bulkMenuEntries(registry, strings, state, bulk, actions),
      bulk: true,
    };
  }
  return {
    label: fill(strings.cardMenuOf, { title: node.title }),
    entries: cardMenuEntries(
      {
        registry,
        strings,
        tree: state.tree,
        node,
        focusId: state.ui.focusId,
        pinned: state.ui.pinned,
        pinnedRow: request.pinned === true,
        docked: selectDockSlot(state, node.id) === "side" ? node.id : null,
        ...(config.dock.bottom
          ? { bottomDocked: selectDockSlot(state, node.id) === "bottom" ? node.id : null }
          : {}),
        watches: input.watches,
        shareOpens: input.shareOpens,
        cardIdShown: showsCardId(config, node),
        tiles: config.tiles,
        ...(config.tiles.breakpoints.length > 0 ? { breakpoint: domTileBreakpoint(node.id) } : {}),
      },
      actions,
    ),
    bulk: false,
  };
}
