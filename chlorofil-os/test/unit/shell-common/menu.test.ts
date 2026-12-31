/**
 * The menus' controllers (spec 05-shell §3, §3.2, §2.8, plan decisions 222, 229): one open menu's
 * keys, type-ahead, submenu and close reasons; the touch long-press; the card menu's request, its
 * toggle and the `ui.cardMenu.open` hook; the card menu's model.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { createPanelState } from "@/core/panel";
import type { ShellContext } from "@/shell-common/controller";
import {
  type CardMenuRequest,
  cardMenuModel,
  createCardMenuController,
  createLongPress,
  createMenuController,
  HOLD_MS,
  initialMenuIndex,
  type MenuCloseReason,
  type MenuItemModel,
  SLOP_PX,
  TOUCH_MENU_MS,
} from "@/shell-common/menuController";
import { shellConfigOf } from "@/shell-common/strings";
import { registerDockTools } from "@/shell-common/tools/panelTools";
import { registerUiTools } from "@/shell-common/tools/ui";
import { EMPTY_WATCHES } from "@/core/notifications";
import type { CardMenuActions } from "@/shell-common/cardMenu";
import { build, harness, registerTestTypes, registerDockType } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();
registerDockType();

/** Items "Apple", "Banana", "Berry" (a submenu) and "Cherry" (disabled), recording choices. */
function itemsOf(chosen: string[]): MenuItemModel[] {
  const item = (key: string, label: string, extra: Partial<MenuItemModel> = {}): MenuItemModel => ({
    key,
    label,
    disabled: false,
    submenu: false,
    select: () => chosen.push(key),
    ...extra,
  });
  return [
    item("apple", "Apple"),
    item("banana", "Banana"),
    item("berry", "Berry", { submenu: true }),
    item("cherry", "Cherry", { disabled: true }),
  ];
}

/** A menu over `itemsOf` with a page that records focus moves and closes. */
function menuOf(side = false) {
  const chosen: string[] = [];
  const items = itemsOf(chosen);
  const log: string[] = [];
  const closes: MenuCloseReason[] = [];
  let focused = -1;
  const menu = createMenuController({
    items: () => items,
    side,
    page: {
      focused: () => focused,
      focus: (index) => {
        focused = index;
        log.push(`focus ${String(index)}`);
      },
      focusSubmenu: () => log.push("submenu"),
      returnFocus: () => log.push("return"),
      tabOut: () => log.push("tab"),
    },
    onClose: (reason) => {
      closes.push(reason);
      log.push(`close ${reason}`);
    },
  });
  const at = (index: number) => {
    focused = index;
  };
  return { menu, chosen, log, closes, at, focused: () => focused };
}

describe("menu controller", () => {
  it("focuses the keyed, last, first or current item on open", () => {
    const items = [
      { key: "a" },
      { key: "b", current: true },
      { key: "c" },
    ] as const satisfies readonly Pick<MenuItemModel, "key" | "current">[];
    expect(initialMenuIndex(items)).toBe(1);
    expect(initialMenuIndex(items, { initialFocus: "first" })).toBe(0);
    expect(initialMenuIndex(items, { initialFocus: "last" })).toBe(2);
    expect(initialMenuIndex(items, { initialKey: "c", initialFocus: "first" })).toBe(2);
    expect(initialMenuIndex(items, { initialKey: "zz" })).toBe(1);
    expect(initialMenuIndex([])).toBe(-1);
  });

  it("wraps Up and Down, and Home and End go to the ends", () => {
    const { menu, at, focused } = menuOf();
    at(3);
    expect(menu.key({ key: "ArrowDown" })).toBe(true);
    expect(focused()).toBe(0);
    expect(menu.key({ key: "ArrowUp" })).toBe(true);
    expect(focused()).toBe(3);
    menu.key({ key: "Home" });
    expect(focused()).toBe(0);
    menu.key({ key: "End" });
    expect(focused()).toBe(3);
    at(-1);
    menu.key({ key: "ArrowUp" });
    expect(focused()).toBe(3);
  });

  it("type-ahead moves to the next item starting with the letter, and ignores chords", () => {
    const { menu, at, focused } = menuOf();
    at(0);
    expect(menu.key({ key: "b" })).toBe(true);
    expect(focused()).toBe(1);
    menu.key({ key: "B" });
    expect(focused()).toBe(2);
    menu.key({ key: "b" });
    expect(focused()).toBe(1);
    expect(menu.key({ key: "a", ctrlKey: true })).toBe(false);
    expect(menu.key({ key: "F2" })).toBe(false);
    expect(menu.key({ key: "z" })).toBe(true);
    expect(focused()).toBe(1);
  });

  it("Enter chooses: closes, returns focus, then runs the item", () => {
    const { menu, at, chosen, log } = menuOf();
    at(1);
    expect(menu.key({ key: "Enter" })).toBe(true);
    expect(log).toEqual(["close select", "return"]);
    expect(chosen).toEqual(["banana"]);
  });

  it("never chooses a disabled item", () => {
    const { menu, at, chosen, closes } = menuOf();
    at(3);
    expect(menu.key({ key: " " })).toBe(true);
    menu.choose(3);
    expect(chosen).toEqual([]);
    expect(closes).toEqual([]);
  });

  it("opens a submenu on its item, focuses into it when chosen again, and a move closes it", () => {
    const { menu, at, log } = menuOf();
    at(2);
    expect(menu.key({ key: "ArrowRight" })).toBe(true);
    expect(menu.snapshot().submenu).toBe("berry");
    menu.choose(2);
    expect(log).toContain("submenu");
    menu.key({ key: "ArrowDown" });
    expect(menu.snapshot().submenu).toBeNull();
    at(0);
    expect(menu.key({ key: "ArrowRight" })).toBe(false);
  });

  it("a pointer over another item closes the open submenu, over its own item keeps it", () => {
    const { menu } = menuOf();
    menu.choose(2);
    menu.hover(2);
    expect(menu.snapshot().submenu).toBe("berry");
    menu.hover(0);
    expect(menu.snapshot().submenu).toBeNull();
  });

  it("Escape closes and returns focus; Tab closes and hands focus on, unconsumed", () => {
    const escape = menuOf();
    expect(escape.menu.key({ key: "Escape" })).toBe(true);
    expect(escape.log).toEqual(["close escape", "return"]);
    const tab = menuOf();
    expect(tab.menu.key({ key: "Tab" })).toBe(false);
    expect(tab.log).toEqual(["close tab", "tab"]);
    const outside = menuOf();
    outside.menu.close("outside");
    expect(outside.log).toEqual(["close outside"]);
  });

  it("Left closes a submenu back to its item and is not consumed in a top menu", () => {
    const side = menuOf(true);
    expect(side.menu.key({ key: "ArrowLeft" })).toBe(true);
    expect(side.log).toEqual(["close escape", "return"]);
    const top = menuOf();
    expect(top.menu.key({ key: "ArrowLeft" })).toBe(false);
    expect(top.closes).toEqual([]);
  });

  it("select closes the menu before running an item of its submenu", () => {
    const { menu, log } = menuOf();
    menu.choose(2);
    const ran = vi.fn(() => log.push("ran"));
    menu.select(ran);
    expect(menu.snapshot().submenu).toBeNull();
    expect(log).toEqual(["close select", "return", "ran"]);
  });
});

describe("long-press", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A long-press on a fake clock, recording where it fired. */
  function pressOf() {
    vi.useFakeTimers();
    let clock = 0;
    const fired: { x: number; y: number }[] = [];
    const press = createLongPress({ onLongPress: (at) => fired.push(at), now: () => clock });
    const tick = (ms: number) => {
      clock += ms;
      vi.advanceTimersByTime(ms);
    };
    return { press, fired, tick };
  }

  const touch = { pointerId: 1, pointerType: "touch", x: 10, y: 20 };

  it("fires after a touch held HOLD_MS, then swallows the click", () => {
    const { press, fired, tick } = pressOf();
    press.down(touch, {});
    tick(HOLD_MS - 1);
    expect(fired).toEqual([]);
    tick(1);
    expect(fired).toEqual([{ x: 10, y: 20 }]);
    expect(press.click()).toBe(true);
    expect(press.click()).toBe(false);
  });

  it("is cancelled by moving SLOP_PX, by the pointer going up, and never starts for a mouse", () => {
    const { press, fired, tick } = pressOf();
    press.down(touch, {});
    press.move({ ...touch, x: 10 + SLOP_PX - 1 });
    press.move({ ...touch, pointerId: 2, x: 500 });
    press.move({ ...touch, x: 10 + SLOP_PX });
    tick(HOLD_MS);
    press.down(touch, {});
    press.end();
    tick(HOLD_MS);
    press.down({ ...touch, pointerType: "mouse" }, {});
    tick(HOLD_MS);
    expect(fired).toEqual([]);
    expect(press.click()).toBe(false);
  });

  it("leaves a press an inner element's long-press took", () => {
    const { press, fired, tick } = pressOf();
    const inner = createLongPress({ onLongPress: () => undefined });
    const event = {};
    inner.down(touch, event);
    press.down(touch, event);
    tick(HOLD_MS);
    expect(fired).toEqual([]);
    inner.end();
  });

  it("swallows the native contextmenu of a touch press for TOUCH_MENU_MS", () => {
    const { press, tick } = pressOf();
    expect(press.contextMenu()).toBe(false);
    press.down(touch, {});
    press.end();
    tick(TOUCH_MENU_MS - 1);
    expect(press.contextMenu()).toBe(true);
    tick(1);
    expect(press.contextMenu()).toBe(false);
  });
});

/** A card menu controller with `ui.cardMenu.open` registered on its `show`, over root > a, b. */
function cardMenuOf(anchor?: (id: string) => Pick<CardMenuRequest<string>, "opener" | "trigger">) {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
  const layout = DEFAULT_LAYOUT_OPTIONS;
  const shell: ShellContext = { store, registry, layout, config: shellConfigOf() };
  const cardMenu = createCardMenuController<string>(shell, { anchor: anchor ?? (() => undefined) });
  registerUiTools(registry, {
    layout,
    panel: createPanelState(store, layout, true),
    hasTitle: () => false,
    beginRename: () => false,
    openSwitcher: () => undefined,
    openCardMenu: cardMenu.show,
    openSettings: () => undefined,
    openPicker: () => undefined,
  });
  return { shell, store, registry, cardMenu };
}

describe("card menu controller", () => {
  it("opens for the entry point that asked, and that entry point again closes it", async () => {
    const { cardMenu } = cardMenuOf();
    const listener = vi.fn();
    cardMenu.subscribe(listener);
    cardMenu.open({ cardId: "a", opener: "kebab-a", trigger: "button", focusLast: true });
    await flush();
    expect(cardMenu.snapshot().request).toEqual({
      cardId: "a",
      opener: "kebab-a",
      trigger: "button",
      focusLast: true,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    cardMenu.open({ cardId: "a", opener: "kebab-a", trigger: "button" });
    await flush();
    expect(cardMenu.snapshot().request).toBeNull();
  });

  it("a context entry point on the same element opens it rather than closing", async () => {
    const { cardMenu } = cardMenuOf();
    cardMenu.open({ cardId: "a", opener: "row-a", trigger: "button" });
    await flush();
    cardMenu.open({ cardId: "a", opener: "row-a", trigger: "context", at: { x: 1, y: 2 } });
    await flush();
    expect(cardMenu.snapshot().request).toMatchObject({ trigger: "context", at: { x: 1, y: 2 } });
  });

  it("anchors a palette or assistant request at the shell's anchor, and refuses without one", async () => {
    const anchored = cardMenuOf((id) => ({ opener: `kebab-${id}`, trigger: "button" }));
    expect(
      (await anchored.registry.callTool("ui.cardMenu.open", { cardId: "b" }, "ui")).isError,
    ).toBeUndefined();
    expect(anchored.cardMenu.snapshot().request).toEqual({
      cardId: "b",
      opener: "kebab-b",
      trigger: "button",
    });
    const bare = cardMenuOf();
    expect(bare.cardMenu.show("b")).toBe(false);
    expect(bare.cardMenu.show("gone")).toBe(false);
    expect(bare.cardMenu.snapshot().request).toBeNull();
  });

  it("close drops the open menu", async () => {
    const { cardMenu } = cardMenuOf();
    cardMenu.open({ cardId: "a", opener: "kebab-a", trigger: "button" });
    await flush();
    const open = cardMenu.snapshot();
    cardMenu.close();
    expect(cardMenu.snapshot().request).toBeNull();
    expect(cardMenu.snapshot()).not.toBe(open);
  });
});

describe("card menu model", () => {
  const actions: CardMenuActions = {
    open: () => undefined,
    beginRename: () => undefined,
    openShare: () => undefined,
    share: () => undefined,
    copyId: () => undefined,
    openPicker: () => undefined,
    duplicate: () => undefined,
    openSettings: () => undefined,
    openHistory: () => undefined,
    requestDelete: () => undefined,
  };

  it("lists the card's items under its title, and nothing for a card that is gone", () => {
    const { shell } = cardMenuOf();
    const input = { watches: EMPTY_WATCHES, shareOpens: false };
    const model = cardMenuModel(shell, { cardId: "a" }, input, actions);
    expect(model?.bulk).toBe(false);
    expect(model?.label).toContain("Card 1");
    expect(model?.entries.some((entry) => entry.kind === "item" && entry.key === "rename")).toBe(
      true,
    );
    expect(cardMenuModel(shell, { cardId: "gone" }, input, actions)).toBeNull();
  });

  it("treats bottom-docked cards as docked for Open wording and Size scope rules", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID], ["b", "a"]));
    const layout = DEFAULT_LAYOUT_OPTIONS;
    registerDockTools(registry, true);
    const config = shellConfigOf({
      tiles: {
        resize: { menu: true, handle: true },
        scope: { docked: false },
        presets: [{ label: "Wide", cols: 2, rows: 1 }],
      },
      dock: { bottom: true },
    });
    const shell: ShellContext = { store, registry, layout, config };
    const input = { watches: EMPTY_WATCHES, shareOpens: false };
    const before = cardMenuModel(shell, { cardId: "b" }, input, actions);
    expect(before?.entries.some((entry) => entry.kind === "item" && entry.key === "size")).toBe(
      true,
    );
    await registry.callTool("ui.card.dock", { cardId: "a", position: "bottom" }, "ui");
    await flush();
    const dockedMenu = cardMenuModel(shell, { cardId: "a" }, input, actions);
    const openItem = dockedMenu?.entries.find(
      (entry) => entry.kind === "item" && entry.key === "open",
    );
    const bottomItem = dockedMenu?.entries.find(
      (entry) => entry.kind === "item" && entry.key === "dockBottom",
    );
    expect(openItem?.kind === "item" && openItem.label).toBe(config.strings.showInDock);
    expect(bottomItem?.kind === "item" && bottomItem.label).toBe(config.strings.undock);
    const childMenu = cardMenuModel(shell, { cardId: "b" }, input, actions);
    expect(childMenu?.entries.some((entry) => entry.kind === "item" && entry.key === "size")).toBe(
      false,
    );
  });
});
