/**
 * The dock's width (spec 05-shell §1.4, plan decision 123): a device pref in `ui.dockWidth`, held
 * to `DOCK_WIDTH`'s range by the reducer and on load, kept on import, and a UI action.
 */
import { describe, expect, it } from "vitest";
import { isUiAction } from "@/core/access";
import { importedUi } from "@/core/exportImport";
import { clampDockWidth, DOCK_WIDTH } from "@/core/model";
import { parseWorkspace } from "@/core/validate";
import { initialState } from "@/core/workspace";
import { apply } from "./fixtures";

describe("dock width (spec 05-shell §1.2, decision 123)", () => {
  it("is unset at first and set, rounded and clamped by setDockWidth", () => {
    expect(initialState.ui.dockWidth).toBeUndefined();
    expect(apply(initialState, { type: "setDockWidth", width: 420.4 }).ui.dockWidth).toBe(420);
    expect(apply(initialState, { type: "setDockWidth", width: 10 }).ui.dockWidth).toBe(
      DOCK_WIDTH.min,
    );
    expect(apply(initialState, { type: "setDockWidth", width: 5000 }).ui.dockWidth).toBe(
      DOCK_WIDTH.max,
    );
  });

  it("returns the same state for the width in effect", () => {
    const set = apply(initialState, { type: "setDockWidth", width: 400 });
    expect(apply(set, { type: "setDockWidth", width: 400 })).toBe(set);
  });

  it("is a UI action", () => {
    expect(isUiAction({ type: "setDockWidth", width: 400 })).toBe(true);
  });

  it("is clamped on load and refused when not a number", () => {
    const stored = (dockWidth: unknown) =>
      parseWorkspace({ tree: initialState.tree, ui: { ...initialState.ui, dockWidth } });
    const wide = stored(9999);
    expect(wide.ok && wide.state.ui.dockWidth).toBe(DOCK_WIDTH.max);
    expect(stored("wide").ok).toBe(false);
    const unset = parseWorkspace({ tree: initialState.tree, ui: initialState.ui });
    expect(unset.ok && unset.state.ui.dockWidth).toBeUndefined();
  });

  it("is kept on import, as the other device prefs", () => {
    const set = apply(initialState, { type: "setDockWidth", width: 500 });
    expect(importedUi(set.ui).dockWidth).toBe(500);
  });

  it("clampDockWidth holds the range", () => {
    expect(clampDockWidth(DOCK_WIDTH.initial)).toBe(DOCK_WIDTH.initial);
    expect(clampDockWidth(-1)).toBe(DOCK_WIDTH.min);
    expect(clampDockWidth(Number.MAX_SAFE_INTEGER)).toBe(DOCK_WIDTH.max);
  });
});
