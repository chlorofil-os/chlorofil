/**
 * The dock's controller and tools (spec 05-shell §1.4, 07-commands §5.3, plan decisions 229, 239,
 * 245): which card shows, the frame's width, height and placement, the resize save, Undock and
 * focus around the dock, and the dock tools' tabs (`ui.dock.activate`, `ui.card.undock` by card,
 * opening a docked card).
 */
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_LAYOUT_OPTIONS,
  DOCK_HEIGHT,
  DOCK_TYPE,
  DOCK_WIDTH,
  type LayoutSpec,
  linkTargetId,
  ROOT_ID,
  selectDockActiveTargetId,
  selectDockLinks,
  selectDockSlot,
} from "@/core";
import { createPanelState } from "@/core/panel";
import { refusalOfResult } from "@/core/refusal";
import { MUTATING } from "@/core/tools/common";

import type { ShellContext } from "@/shell-common/controller";
import {
  createDockController,
  type DockFocus,
  dockFrameHeight,
  dockFrameWidth,
} from "@/shell-common/dockController";
import { canvasModel } from "@/shell-common/canvas";
import { layoutOrder, layoutSource } from "@/shell-common/layouts";
import { watchDockFocus } from "@/shell-common/dockFocus";
import { resizeKeyWidth } from "@/shell-common/resizeHandle";
import { DEFAULT_SHELL_STRINGS, shellConfigOf } from "@/shell-common/strings";
import { registerDockTools } from "@/shell-common/tools/panelTools";
import { build, harness, registerTestTypes, registerDockType } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();
registerDockType();

/** A dock controller over a workspace with cards `a` and `b`, with the dock tools registered. */
function dockOf(wide = true, focus?: DockFocus) {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
  const layout = DEFAULT_LAYOUT_OPTIONS;
  registerDockTools(registry);
  const shell: ShellContext = { store, registry, layout, config: shellConfigOf() };
  const panel = createPanelState(store, layout, wide);
  const dock = createDockController(shell, { panel, ...(focus ? { focus } : {}) });
  const call = async (tool: string, args = {}) => {
    await registry.callTool(tool, args, "ui");
    await flush();
  };
  return { shell, panel, dock, call };
}

describe("dock controller", () => {
  it("shows nothing docked at first, beside the stage on a wide viewport", () => {
    const { dock } = dockOf();
    expect(dock.snapshot()).toEqual({
      cardId: undefined,
      width: DOCK_WIDTH.initial,
      overlay: false,
      position: "side",
      height: DOCK_HEIGHT.initial,
    });
    expect(dock.snapshot()).toBe(dock.snapshot());
  });

  it("follows the docked card and Undock while started", async () => {
    const { dock, call } = dockOf();
    const listener = vi.fn();
    dock.subscribe(listener);
    const stop = dock.start();
    await call("ui.card.dock", { cardId: "a" });
    expect(dock.snapshot().cardId).toBe("a");
    expect(listener).toHaveBeenCalledTimes(1);
    dock.undock();
    await flush();
    expect(dock.snapshot().cardId).toBeUndefined();
    stop();
    await call("ui.card.dock", { cardId: "b" });
    expect(dock.snapshot().cardId).toBeUndefined();
    dock.start();
    expect(dock.snapshot().cardId).toBe("b");
  });

  it("overlays the stage below 1024px, following the panel state", () => {
    const { dock, panel } = dockOf(false);
    expect(dock.snapshot().overlay).toBe(true);
    dock.start();
    panel.setWide(true);
    expect(dock.snapshot().overlay).toBe(false);
  });

  it("previews a resize draft and saves the width once through ui.dock.setWidth", async () => {
    const { shell, dock } = dockOf();
    dock.start();
    dock.draftWidth(444);
    expect(dock.snapshot().width).toBe(444);
    expect(shell.store.getState().ui.dockWidth).toBeUndefined();
    dock.draftWidth(null);
    expect(dock.snapshot().width).toBe(DOCK_WIDTH.initial);
    dock.commitWidth(480);
    await flush();
    expect(shell.store.getState().ui.dockWidth).toBe(480);
    expect(dock.snapshot().width).toBe(480);
  });

  it("holds the frame to half the row beside the stage, to the stage's width over it", () => {
    expect(dockFrameWidth(360, false)).toBe("min(360px, 50%)");
    expect(dockFrameWidth(360, true)).toBe("min(360px, calc(100% - 1rem))");
  });

  it("has a second controller for the bottom slot: its own card, no overlay, its own height", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
    const layout = DEFAULT_LAYOUT_OPTIONS;
    registerDockTools(registry, true);
    const config = shellConfigOf({ dock: { bottom: true } });
    const shell: ShellContext = { store, registry, layout, config };
    const panel = createPanelState(store, layout, false);
    const side = createDockController(shell, { panel });
    const dock = createDockController(shell, { panel, position: "bottom" });
    side.start();
    dock.start();
    expect(dock.snapshot()).toMatchObject({ position: "bottom", overlay: false });
    await registry.callTool("ui.card.dock", { cardId: "a", position: "bottom" }, "ui");
    await registry.callTool("ui.card.dock", { cardId: "b" }, "ui");
    await flush();
    expect(dock.snapshot().cardId).toBe("a");
    expect(side.snapshot().cardId).toBe("b");
    dock.undock();
    await flush();
    expect(dock.snapshot().cardId).toBeUndefined();
    expect(side.snapshot().cardId).toBe("b");
    dock.draftHeight(222);
    expect(dock.snapshot().height).toBe(222);
    expect(store.getState().ui.dockHeight).toBeUndefined();
    dock.draftHeight(null);
    dock.commitHeight(240);
    await flush();
    expect(store.getState().ui.dockHeight).toBe(240);
    expect(dock.snapshot().height).toBe(240);
    expect(dockFrameHeight(240)).toBe("min(240px, 50%)");
  });

  it("registers ui.dock.setHeight only in a shell with the bottom slot", () => {
    const side = harness(build(["a", ROOT_ID])).registry;
    registerDockTools(side);
    expect(side.listTools("ui").some((tool) => tool.name === "ui.dock.setHeight")).toBe(false);
    const bottom = harness(build(["a", ROOT_ID])).registry;
    registerDockTools(bottom, true);
    expect(bottom.listTools("ui").some((tool) => tool.name === "ui.dock.setHeight")).toBe(true);
  });

  it("resizes from the top edge with the up and down arrows", () => {
    expect(resizeKeyWidth("ArrowUp", false, 280, DOCK_HEIGHT, "top")).toBe(296);
    expect(resizeKeyWidth("ArrowDown", true, 280, DOCK_HEIGHT, "top")).toBe(216);
    expect(resizeKeyWidth("ArrowLeft", false, 280, DOCK_HEIGHT, "top")).toBeUndefined();
    expect(resizeKeyWidth("End", false, 280, DOCK_HEIGHT, "top")).toBe(DOCK_HEIGHT.max);
  });

  it("refuses undock and activate of a card that is not docked with notDocked (07-commands §5.3)", async () => {
    const { shell, call } = dockOf();
    await call("ui.card.dock", { cardId: "a" });
    const undock = await shell.registry.callTool("ui.card.undock", { cardId: "b" }, "ui");
    expect(refusalOfResult(undock)?.code).toBe("notDocked");
    expect(refusalOfResult(undock)?.params).toEqual({ cardId: "b" });
    const activate = await shell.registry.callTool("ui.dock.activate", { cardId: "b" }, "ui");
    expect(refusalOfResult(activate)?.code).toBe("notDocked");
  });

  it("ui.dock.activate activates the named card's tab and ui.card.undock with a cardId removes only that tab", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID]));
    registerDockTools(registry);
    for (const cardId of ["a", "b", "c"]) await registry.callTool("ui.card.dock", { cardId }, "ui");
    expect(selectDockActiveTargetId(store.getState().tree, "side")).toBe("c");

    await registry.callTool("ui.dock.activate", { cardId: "a" }, "ui");
    expect(selectDockActiveTargetId(store.getState().tree, "side")).toBe("a");

    await registry.callTool("ui.card.undock", { cardId: "b" }, "ui");
    const state = store.getState();
    expect(["a", "b", "c"].map((id) => selectDockSlot(state, id))).toEqual([
      "side",
      undefined,
      "side",
    ]);
    expect(selectDockActiveTargetId(state.tree, "side")).toBe("a");
    expect(selectDockLinks(state.tree, "side").map((link) => linkTargetId(link))).toEqual([
      "a",
      "c",
    ]);
  });

  it("opening a docked card activates its tab and keeps the stage (05-shell §1.4)", async () => {
    const { shell, call } = dockOf();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.dock", { cardId: "b" });
    const result = await shell.registry.callTool("workspace.nav.focus", { cardId: "a" }, "ui");
    const state = shell.store.getState();
    expect(result.structuredContent).toEqual({ id: "a", docked: true });
    expect(selectDockActiveTargetId(state.tree, "side")).toBe("a");
    expect(state.ui.focusId).toBe(ROOT_ID);
  });

  it("sends focus to the undocked card's tile, only while started", async () => {
    const focus = { intoDock: vi.fn(), toTile: vi.fn() };
    const { dock, call } = dockOf(true, focus);
    const stop = dock.start();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.undock");
    expect(focus.toTile).toHaveBeenCalledWith("a");
    expect(focus.intoDock).not.toHaveBeenCalled();
    stop();
    await call("ui.card.dock", { cardId: "a" });
    await call("ui.card.undock");
    expect(focus.toTile).toHaveBeenCalledTimes(1);
  });

  it("sends focus into the dock when the docked card is opened", async () => {
    const focus = { intoDock: vi.fn(), toTile: vi.fn() };
    const { dock, call } = dockOf(true, focus);
    dock.start();
    await call("ui.card.dock", { cardId: "a" });
    await call("workspace.nav.focus", { cardId: "a" });
    expect(focus.intoDock).toHaveBeenCalledTimes(1);
  });

  it("never includes dock card in root layout items", async () => {
    const { shell, call } = dockOf();
    await call("ui.card.dock", { cardId: "a" });
    const source = layoutSource(
      shell.store.getState(),
      ROOT_ID,
      {
        source: "children",
        layout: "grid",
      },
      shell.config.dock,
    );
    expect(source.items.some((i) => i.node.type === DOCK_TYPE)).toBe(false);
  });

  describe("with dock.placeholder off (decision 322)", () => {
    const { dock: off, tiles } = shellConfigOf({ dock: { placeholder: false } });
    const on = shellConfigOf().dock;
    const grid: LayoutSpec = { source: "children", layout: "grid" };
    const canvas: LayoutSpec = { source: "children", layout: "canvas" };
    const ids = (items: readonly { readonly id: string }[]) => items.map((item) => item.id);

    it("leaves a docked card out of its parent's grid, any tab of the dock, until Undock", async () => {
      const { shell, call } = dockOf();
      const shown = (dock = off, spec = grid) =>
        ids(layoutSource(shell.store.getState(), ROOT_ID, spec, dock).items);
      expect(shown()).toEqual(["a", "b"]);
      await call("ui.card.dock", { cardId: "a" });
      expect(shown()).toEqual(["b"]);
      expect(shown(on)).toEqual(["a", "b"]);
      expect(shown(off, { source: "children", layout: "list" })).toEqual(["a", "b"]);
      expect(shown(off, { source: { types: ["container"] }, layout: "grid" })).toContain("a");
      await call("ui.card.dock", { cardId: "b" });
      const state = shell.store.getState();
      expect(shown()).toEqual([]);
      expect(layoutSource(state, ROOT_ID, grid, off).allDocked).toBe(true);
      expect(layoutSource(state, ROOT_ID, grid, on).allDocked).toBeUndefined();
      await call("ui.card.undock", { cardId: "a" });
      expect(shown()).toEqual(["a"]);
    });

    it("leaves it out of a canvas and of a Shift-click range there, but keeps its cell", async () => {
      const { shell, call } = dockOf();
      const model = (dock = off) => {
        const state = shell.store.getState();
        const { items } = layoutSource(state, ROOT_ID, canvas, dock);
        const nodes = items.map((item) => item.node);
        return canvasModel(state, nodes, { tiles, dock }, undefined).tiles;
      };
      const before = model().find((tile) => tile.node.id === "b")?.placement;
      await call("ui.card.dock", { cardId: "a" });
      expect(model().map((tile) => tile.node.id)).toEqual(["b"]);
      expect(model()[0]?.placement).toEqual(before);
      expect(model(on)).toHaveLength(2);
      const state = shell.store.getState();
      const source = layoutSource(state, ROOT_ID, canvas, off);
      expect(layoutOrder(state, source, canvas, DEFAULT_SHELL_STRINGS)).toEqual(["b"]);
    });
  });

  it("passes the opened card's id on ui.assistant.open so bottom-slot focus targets the bottom dock", async () => {
    const {
      shell: { registry },
    } = dockOf();
    const intoDock = vi.fn();
    const toTile = vi.fn();
    registry.register({
      name: "ui.assistant.open",
      title: "Open assistant",
      description: "Opens an assistant card in the dock.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: MUTATING,
      exposedTo: ["ui"],
      sync: true,
      handler: () => ({ id: "ast1", docked: true }),
    });
    const stop = watchDockFocus(registry, intoDock, toTile);
    await registry.callTool("ui.assistant.open", {}, "ui");
    expect(intoDock).toHaveBeenCalledWith("ast1");
    expect(toTile).not.toHaveBeenCalled();
    stop();
  });
});
