/**
 * The bottom dock's height (spec 05-shell §1.4, plan decision 239): a device pref in
 * `ui.dockHeight`, held to `DOCK_HEIGHT`'s range by the reducer and on load, kept on import, and a
 * UI action.
 */
import { describe, expect, it } from "vitest";
import { isUiAction } from "@/core/access";
import { importedUi } from "@/core/exportImport";
import { clampDockHeight, DOCK_HEIGHT } from "@/core/model";
import { parseWorkspace } from "@/core/validate";
import { initialState } from "@/core/workspace";
import { apply } from "./fixtures";

describe("dock height (spec 05-shell §1.4, decision 239)", () => {
  it("is unset at first and set, rounded and clamped by setDockHeight", () => {
    expect(initialState.ui.dockHeight).toBeUndefined();
    expect(apply(initialState, { type: "setDockHeight", height: 200.4 }).ui.dockHeight).toBe(200);
    expect(apply(initialState, { type: "setDockHeight", height: 10 }).ui.dockHeight).toBe(
      DOCK_HEIGHT.min,
    );
    expect(apply(initialState, { type: "setDockHeight", height: 5000 }).ui.dockHeight).toBe(
      DOCK_HEIGHT.max,
    );
  });

  it("returns the same state for the height in effect", () => {
    const set = apply(initialState, { type: "setDockHeight", height: 240 });
    expect(apply(set, { type: "setDockHeight", height: 240 })).toBe(set);
  });

  it("leaves the side dock's width alone", () => {
    const wide = apply(initialState, { type: "setDockWidth", width: 500 });
    expect(apply(wide, { type: "setDockHeight", height: 240 }).ui.dockWidth).toBe(500);
  });

  it("is a UI action", () => {
    expect(isUiAction({ type: "setDockHeight", height: 240 })).toBe(true);
  });

  it("is clamped on load and refused when not a number", () => {
    const stored = (dockHeight: unknown) =>
      parseWorkspace({ tree: initialState.tree, ui: { ...initialState.ui, dockHeight } });
    const tall = stored(9999);
    expect(tall.ok && tall.state.ui.dockHeight).toBe(DOCK_HEIGHT.max);
    expect(stored("tall").ok).toBe(false);
    const unset = parseWorkspace({ tree: initialState.tree, ui: initialState.ui });
    expect(unset.ok && unset.state.ui.dockHeight).toBeUndefined();
  });

  it("is kept on import, as the other device prefs", () => {
    const set = apply(initialState, { type: "setDockHeight", height: 300 });
    expect(importedUi(set.ui).dockHeight).toBe(300);
  });

  it("clampDockHeight holds the range", () => {
    expect(clampDockHeight(DOCK_HEIGHT.initial)).toBe(DOCK_HEIGHT.initial);
    expect(clampDockHeight(-1)).toBe(DOCK_HEIGHT.min);
    expect(clampDockHeight(Number.MAX_SAFE_INTEGER)).toBe(DOCK_HEIGHT.max);
  });
});
