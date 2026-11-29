/**
 * The navigation panel's controller (spec 05-shell §2.3, plan decisions 229, 230): the snapshot of
 * view and width, the hide reasons, and where `settle` sends keyboard focus.
 */
import { describe, expect, it, vi } from "vitest";
import { type LayoutOptions, PANEL_WIDTH, ROOT_ID } from "@/core/model";

import type { ShellContext } from "@/shell-common/controller";
import {
  createPanelController,
  type PanelController,
  type PanelFocus,
} from "@/shell-common/panelController";
import { shellConfigOf } from "@/shell-common/strings";
import { registerPanelTools } from "@/shell-common/tools/panelTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

/** The moves a shell is asked for, in order. */
function recorder(extra: Partial<PanelFocus> = {}): { moves: string[]; focus: PanelFocus } {
  const moves: string[] = [];
  return {
    moves,
    focus: {
      intoPanel: () => moves.push("panel"),
      toStage: (nextFrame) => moves.push(nextFrame ? "stage-later" : "stage"),
      ...extra,
    },
  };
}

/** A started panel controller with the panel tools on its state, as a shell wires them. */
function panelOf(
  wide: boolean,
  shellLayout: LayoutOptions["default"] = "cards",
): { shell: ShellContext; panel: PanelController; stop: () => void } {
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const layout: LayoutOptions = { default: shellLayout, userCanChange: true };
  const shell: ShellContext = { store, registry, layout, config: shellConfigOf() };
  const panel = createPanelController(shell, { wide });
  registerPanelTools(registry, layout, panel.state);
  return { shell, panel, stop: panel.start() };
}

describe("panel controller: snapshot", () => {
  it("shows the panel view and the stored width, the same object while nothing changes", async () => {
    const { panel } = panelOf(true);
    const first = panel.snapshot();
    expect(first.view).toBe(panel.state.get());
    expect(first.view.open).toBe(false);
    expect(first.width).toBe(PANEL_WIDTH.initial);
    expect(panel.snapshot()).toBe(first);
    const listener = vi.fn();
    panel.subscribe(listener);
    panel.toggle(true);
    await flush();
    expect(panel.snapshot().view.open).toBe(true);
    expect(panel.snapshot().view.mode).toBe("docked");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("previews a resize draft and saves the width once through ui.panel.setWidth", async () => {
    const { shell, panel } = panelOf(true);
    panel.draftWidth(320);
    expect(panel.snapshot().width).toBe(320);
    expect(shell.store.getState().ui.panelWidth).toBeUndefined();
    panel.draftWidth(null);
    expect(panel.snapshot().width).toBe(PANEL_WIDTH.initial);
    panel.commitWidth(340);
    await flush();
    expect(shell.store.getState().ui.panelWidth).toBe(340);
    expect(panel.snapshot().width).toBe(340);
  });

  it("gives the frozen wide view with the current width as the server snapshot", () => {
    const { panel } = panelOf(false);
    const server = panel.serverSnapshot();
    expect(server.view).toBe(panel.state.serverView);
    expect(panel.serverSnapshot()).toBe(server);
    panel.draftWidth(300);
    expect(panel.serverSnapshot().width).toBe(300);
  });

  it("follows the viewport through connectViewport while started", () => {
    const { store, registry } = harness(build());
    const layout: LayoutOptions = { default: "cards", userCanChange: true };
    const off = vi.fn();
    const panel = createPanelController(
      { store, registry, layout, config: shellConfigOf() },
      {
        wide: true,
        connectViewport: (state) => {
          state.setWide(false);
          return off;
        },
      },
    );
    expect(panel.snapshot().view.wide).toBe(true);
    const stop = panel.start();
    expect(panel.snapshot().view.wide).toBe(false);
    stop();
    expect(off).toHaveBeenCalledTimes(1);
  });

  it("stops following after the stop and catches up on the next start", async () => {
    const { shell, panel, stop } = panelOf(true);
    stop();
    void shell.registry.callTool("ui.panel.setWidth", { width: 400 }, "ui");
    await flush();
    expect(panel.snapshot().width).toBe(PANEL_WIDTH.initial);
    panel.start();
    expect(panel.snapshot().width).toBe(400);
  });
});

describe("panel controller: focus (spec 05-shell §2.3)", () => {
  it("focuses into the panel when it opens from hidden, and records where focus was", async () => {
    const { panel } = panelOf(true);
    const capture = vi.fn(() => "opener");
    const { moves, focus } = recorder({ capture });
    panel.settle(focus);
    expect(moves).toEqual([]);
    panel.toggle(true);
    await flush();
    panel.settle(focus);
    expect(moves).toEqual(["panel"]);
    expect(capture).toHaveBeenCalledTimes(1);
    panel.settle(focus);
    expect(moves).toEqual(["panel"]);
  });

  it("never moves focus for a peek, nor when a peek is kept open", async () => {
    const { panel } = panelOf(true);
    const { moves, focus } = recorder();
    panel.state.startPeek();
    panel.settle(focus);
    panel.toggle(true);
    await flush();
    expect(panel.snapshot().view.open).toBe(true);
    panel.settle(focus);
    expect(moves).toEqual([]);
  });

  it("leaves focus alone when a peek ends that focus never entered", () => {
    const { panel } = panelOf(true);
    const { moves, focus } = recorder();
    panel.state.startPeek();
    panel.settle(focus);
    panel.state.endPeek();
    panel.settle(focus);
    expect(moves).toEqual([]);
  });

  it("sends focus to the stage when a docked panel hides with focus inside", async () => {
    const { panel } = panelOf(true);
    const restore = vi.fn(() => true);
    const { moves, focus } = recorder({ restore });
    panel.toggle(true);
    await flush();
    panel.settle(focus);
    panel.focusIn();
    expect(panel.hasFocus()).toBe(true);
    panel.toggle(false);
    await flush();
    panel.settle(focus);
    expect(moves).toEqual(["panel", "stage"]);
    expect(restore).not.toHaveBeenCalled();
    expect(panel.hasFocus()).toBe(false);
  });

  it("keeps focus where it is when the panel hides with focus elsewhere", async () => {
    const { panel } = panelOf(true);
    const { moves, focus } = recorder();
    panel.toggle(true);
    await flush();
    panel.settle(focus);
    panel.focusIn();
    panel.focusOut();
    panel.toggle(false);
    await flush();
    panel.settle(focus);
    expect(moves).toEqual(["panel"]);
  });

  it("returns focus where it was when an overlay hides, else to the stage", async () => {
    for (const restored of [true, false]) {
      const { panel } = panelOf(false);
      const restore = vi.fn(() => restored);
      const { moves, focus } = recorder({ capture: () => "opener", restore, lost: () => true });
      panel.toggle(true);
      await flush();
      expect(panel.snapshot().view.floating).toBe(true);
      panel.settle(focus);
      panel.toggle(false);
      await flush();
      panel.settle(focus);
      expect(restore).toHaveBeenCalledWith("opener");
      expect(moves).toEqual(restored ? ["panel"] : ["panel", "stage"]);
    }
  });

  it("asks the shell whether focus was lost when it can tell", async () => {
    const { panel } = panelOf(true);
    const { moves, focus } = recorder({ lost: () => false });
    panel.toggle(true);
    await flush();
    panel.settle(focus);
    panel.focusIn();
    panel.toggle(false);
    await flush();
    panel.settle(focus);
    expect(moves).toEqual(["panel"]);
  });

  it("closes a floating panel on a press outside and leaves focus to the press", async () => {
    const { panel } = panelOf(false);
    const { moves, focus } = recorder({ lost: () => true });
    panel.pressOutside();
    await flush();
    expect(panel.snapshot().view.open).toBe(false);
    panel.toggle(true);
    await flush();
    panel.settle(focus);
    panel.focusIn();
    panel.pressOutside();
    await flush();
    expect(panel.snapshot().view.open).toBe(false);
    panel.settle(focus);
    expect(moves).toEqual(["panel"]);
  });

  it("does not close a docked panel on a press outside", async () => {
    const { panel } = panelOf(true);
    panel.toggle(true);
    await flush();
    panel.pressOutside();
    await flush();
    expect(panel.snapshot().view.open).toBe(true);
  });

  it("activating a row focuses its card, closes a floating panel and focuses the stage next frame", async () => {
    const { shell, panel } = panelOf(false, "classic");
    const { moves, focus } = recorder();
    panel.toggle(true);
    await flush();
    panel.settle(focus);
    panel.activate("a");
    await flush();
    expect(shell.store.getState().ui.focusId).toBe("a");
    expect(panel.snapshot().view.open).toBe(false);
    panel.settle(focus);
    expect(moves).toEqual(["panel", "stage-later"]);
  });

  it("activating a row goes through the shell's navigate and keeps a docked panel open", async () => {
    const { shell, panel } = panelOf(true);
    const navigate = vi.fn();
    panel.toggle(true);
    await flush();
    panel.activate("a", navigate);
    await flush();
    expect(navigate).toHaveBeenCalledWith("a");
    expect(shell.store.getState().ui.focusId).toBe(ROOT_ID);
    expect(panel.snapshot().view.open).toBe(true);
  });

  it("closes an orphan menu on hide and then moves focus even after a peek", () => {
    const { panel } = panelOf(true);
    const closeOrphanMenu = vi.fn(() => true);
    const { moves, focus } = recorder({ closeOrphanMenu });
    panel.state.startPeek();
    panel.settle(focus);
    panel.state.endPeek();
    panel.settle(focus);
    expect(closeOrphanMenu).toHaveBeenCalledTimes(1);
    expect(moves).toEqual(["stage"]);
  });

  it("takes the view as rendered without moving focus when settle gets no focus", async () => {
    const { panel } = panelOf(true);
    const { moves, focus } = recorder();
    panel.toggle(true);
    await flush();
    panel.settle();
    panel.settle(focus);
    expect(moves).toEqual([]);
  });
});
