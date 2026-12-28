/**
 * One navigation panel tree as every shell draws it (spec 05-shell §2.3): its rows, and what a key
 * or a click on one does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOT_ID, selectVisibleTreeRows, type WorkspaceState } from "@/core";
import type { NativeShell } from "@/shell-common/nativeShell";
import { createNavTree } from "@/shell-common/navTree";
import { shellConfigOf } from "@/shell-common/strings";
import { build, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

/** The tree of `section` over a › b, c, with its tool calls, row focuses and activations. */
function treeOf(section: "cards" | "pinned", rendered?: () => Promise<unknown>) {
  const state: WorkspaceState = build(["a", ROOT_ID], ["b", "a"], ["c", ROOT_ID]);
  const rows = selectVisibleTreeRows(state.tree, ["a"]);
  const log: unknown[] = [];
  const registry = {
    callTool: (name: string, args: unknown) => {
      log.push([name, args]);
      return Promise.resolve({ content: [] });
    },
  };
  const shell = {
    context: { store: { getState: () => state }, registry, config: shellConfigOf({}) },
    actions: { openMenu: () => log.push("menu") },
  } as unknown as NativeShell;
  const list = {
    querySelector: (selector: string) => ({ focus: () => log.push(`focus ${selector}`) }),
  } as unknown as HTMLElement;
  const nav = createNavTree(shell, {
    section,
    rows: () => rows,
    list: () => list,
    setActive: (id) => log.push(`active ${id}`),
    activate: (id) => log.push(`open ${id}`),
    ...(rendered ? { rendered } : {}),
  });
  const press = (id: string, key: string, mods: Partial<KeyboardEvent> = {}) => {
    const preventDefault = vi.fn();
    const event = {
      key,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      preventDefault,
      stopPropagation: vi.fn(),
      ...mods,
    };
    nav.keydown(event as unknown as KeyboardEvent, id);
    return preventDefault.mock.calls.length > 0;
  };
  return { state, nav, log, press };
}

const focusOf = (id: string) => `focus [data-tree-id="${id}"]`;

beforeEach(() => {
  vi.stubGlobal("CSS", { escape: (value: string) => value });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a navigation tree's rows", () => {
  it("marks the focused card, the tab stop, the selection and the rows that toggle", () => {
    const { state, nav } = treeOf("cards");
    const rows = nav.view({ tree: state.tree, focusId: "b", activeId: "c", selection: ["a"] });
    expect(
      rows.map((r) => [r.id, r.current, r.tabindex, r.expanded, r.selected, r.toggles]),
    ).toEqual([
      [ROOT_ID, undefined, -1, "true", "false", false],
      ["a", undefined, -1, "true", "true", true],
      ["b", "page", -1, undefined, "false", false],
      ["c", undefined, 0, undefined, "false", false],
    ]);
  });

  it("shows no selection and no chevron outside Cards", () => {
    const { state, nav } = treeOf("pinned");
    const rows = nav.view({ tree: state.tree, focusId: "b", activeId: "b", selection: ["a"] });
    expect(rows.every((r) => r.selected === undefined && !r.toggles)).toBe(true);
  });
});

describe("a navigation tree's keys and clicks", () => {
  it("moves the tab stop, toggles, opens, and leaves chords to the shell", () => {
    const { log, press } = treeOf("cards");
    expect(press("a", "ArrowDown")).toBe(true);
    expect(press("a", "ArrowLeft")).toBe(true);
    expect(press("a", "Enter")).toBe(true);
    expect(press("a", "ArrowDown", { ctrlKey: true })).toBe(false);
    expect(press("a", "ArrowDown", { altKey: true, shiftKey: true })).toBe(false);
    expect(log).toEqual([
      "active b",
      focusOf("b"),
      ["ui.tree.setExpanded", { cardId: "a", expanded: false }],
      "open a",
    ]);
  });

  it("focuses a moved pin again once the shell has rendered", async () => {
    const { log, press } = treeOf("pinned", () => {
      log.push("rendered");
      return Promise.resolve();
    });
    expect(press("a", "ArrowDown", { altKey: true, shiftKey: true })).toBe(true);
    await flush();
    expect(log).toEqual([["ui.pins.move", { cardId: "a", index: 2 }], "rendered", focusOf("a")]);
  });

  it("selects with a modifier in Cards only", () => {
    const click = { ctrlKey: true, preventDefault: () => undefined } as unknown as MouseEvent;
    const cards = treeOf("cards");
    cards.nav.click(click, "b");
    expect(cards.log).not.toContain("open b");
    const pinned = treeOf("pinned");
    pinned.nav.click(click, "b");
    expect(pinned.log).toEqual(["open b"]);
  });
});
