/**
 * Selection's controller (spec 03-views §3.3, 05-shell §2.3, plan decisions 157, 229): a layout's
 * selection and tab stop, modified clicks and item keys, and the Cards tree's selection.
 */
import { describe, expect, it, vi } from "vitest";
import { ROOT_ID } from "@/core/model";
import { selectVisibleTreeRows } from "@/core";
import {
  createSelectionController,
  extendRowSelection,
  type ItemKey,
  selectionView,
  selectRow,
} from "@/shell-common/selectionController";
import { registerSelectionTools } from "@/shell-common/tools/selectionTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

const ORDERED = ["a", "b", "c"] as const;

/** A key with no modifier but those given. */
const key = (name: string, mods: Partial<ItemKey> = {}): ItemKey => ({
  key: name,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

/** A selection controller over root's children `a`, `b`, `c`, with the selection tools. */
function selectionOf() {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID]));
  registerSelectionTools(registry);
  const shell = { store, registry };
  const selection = createSelectionController(shell);
  const selected = () => store.getState().ui.selection ?? [];
  return { shell, store, registry, selection, selected };
}

describe("selection view", () => {
  it("shows the selection only while all of it is among the items", () => {
    expect(selectionView({ selection: ["a", "b"], active: undefined }, ORDERED).selected).toEqual([
      "a",
      "b",
    ]);
    expect(selectionView({ selection: ["a", "x"], active: undefined }, ORDERED).selected).toEqual(
      [],
    );
  });

  it("gives the tab stop to the active item while shown, else the first", () => {
    expect(selectionView({ selection: [], active: "b" }, ORDERED).active).toBe("b");
    expect(selectionView({ selection: [], active: "x" }, ORDERED).active).toBe("a");
    expect(selectionView({ selection: [], active: undefined }, []).active).toBeUndefined();
  });
});

describe("selection controller", () => {
  it("follows ui.selection while started, and not after the stop", async () => {
    const { selection, registry } = selectionOf();
    const listener = vi.fn();
    selection.subscribe(listener);
    const stop = selection.start();
    await registry.callTool("ui.selection.set", { cardIds: ["a"] }, "ui");
    await flush();
    expect(selection.snapshot().selection).toEqual(["a"]);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    await registry.callTool("ui.selection.clear", {}, "ui");
    await flush();
    expect(selection.snapshot().selection).toEqual(["a"]);
  });

  it("keeps the snapshot while the active item is set again", () => {
    const { selection } = selectionOf();
    selection.setActive("b");
    const before = selection.snapshot();
    selection.setActive("b");
    expect(selection.snapshot()).toBe(before);
    expect(before.active).toBe("b");
  });

  it("leaves a plain click to the shell", () => {
    const { selection } = selectionOf();
    expect(selection.press(ORDERED, "a", { shiftKey: false, ctrlKey: false, metaKey: false })).toBe(
      false,
    );
    expect(selection.snapshot().active).toBeUndefined();
  });

  it("toggles on Ctrl/Cmd-click and extends from the anchor on Shift-click", async () => {
    const { selection, selected } = selectionOf();
    expect(selection.press(ORDERED, "a", { shiftKey: false, ctrlKey: true, metaKey: false })).toBe(
      true,
    );
    await flush();
    expect(selected()).toEqual(["a"]);
    selection.press(ORDERED, "c", { shiftKey: true, ctrlKey: false, metaKey: false });
    await flush();
    expect(selected()).toEqual(["a", "b", "c"]);
    expect(selection.snapshot().active).toBe("c");
    selection.press(ORDERED, "b", { shiftKey: false, ctrlKey: false, metaKey: true });
    await flush();
    expect(selected()).toEqual(["a", "c"]);
  });

  it("moves the tab stop on ↑/↓ and extends on Shift+↓", async () => {
    const { selection, selected } = selectionOf();
    expect(selection.key(ORDERED, "a", key("ArrowDown"))).toEqual({ kind: "focus", id: "b" });
    expect(selection.snapshot().active).toBe("b");
    expect(selection.key(ORDERED, "a", key("ArrowUp"))).toEqual({ kind: "handled" });
    expect(selection.key(ORDERED, "b", key("ArrowDown", { shiftKey: true }))).toEqual({
      kind: "focus",
      id: "c",
    });
    await flush();
    expect(selected()).toEqual(["c"]);
  });

  it("toggles on Space, opens on Enter, clears on Escape, and leaves chords", async () => {
    const { selection, selected } = selectionOf();
    expect(selection.key(ORDERED, "b", key(" "))).toEqual({ kind: "handled" });
    await flush();
    expect(selected()).toEqual(["b"]);
    expect(selection.key(ORDERED, "b", key("Enter"))).toEqual({ kind: "open" });
    expect(selection.key(ORDERED, "b", key("Escape"))).toEqual({ kind: "handled" });
    await flush();
    expect(selected()).toEqual([]);
    expect(selection.key(ORDERED, "b", key("Escape"))).toBeUndefined();
    expect(selection.key(ORDERED, "b", key("ArrowDown", { ctrlKey: true }))).toBeUndefined();
    expect(selection.key(ORDERED, "b", key(" ", { shiftKey: true }))).toBeUndefined();
  });
});

describe("tree selection", () => {
  it("selects among one parent's rows and extends to a sibling", async () => {
    const { shell, store, selected } = selectionOf();
    const rows = () => {
      const state = store.getState();
      return selectVisibleTreeRows(state.tree, state.ui.expandedRows);
    };
    selectRow(shell, rows(), "a", "toggle");
    await flush();
    expect(selected()).toEqual(["a"]);
    const shown = rows();
    const row = shown.find((r) => r.node.id === "b");
    if (!row) throw new Error("no row b");
    const moveTo = vi.fn();
    extendRowSelection(shell, shown, row, 1, moveTo);
    await flush();
    expect(moveTo).toHaveBeenCalledWith("c");
    expect(selected()).toEqual(["a", "b", "c"]);
  });

  it("does nothing without a sibling that way", async () => {
    const { shell, store, selected } = selectionOf();
    const state = store.getState();
    const shown = selectVisibleTreeRows(state.tree, state.ui.expandedRows);
    const first = shown.find((r) => r.node.id === "a");
    if (!first) throw new Error("no row a");
    const moveTo = vi.fn();
    extendRowSelection(shell, shown, first, -1, moveTo);
    await flush();
    expect(moveTo).not.toHaveBeenCalled();
    expect(selected()).toEqual([]);
  });
});
