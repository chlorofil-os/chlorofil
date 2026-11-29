/**
 * The navigation panel's width (spec 05-shell §2.3, plan decision 206): a device pref in
 * `ui.panelWidth`, held to `PANEL_WIDTH`'s range by the reducer, the device reducer and on load,
 * kept on import, and a UI action.
 */
import { describe, expect, it } from "vitest";
import { isUiAction } from "@/core/access";
import { parseDevicePrefs } from "@/core/browser/workspaces";
import { importedUi } from "@/core/exportImport";
import { clampPanelWidth, PANEL_WIDTH } from "@/core/model";
import { parseWorkspace } from "@/core/validate";
import { initialState } from "@/core/workspace";
import { deviceReducer, withDevice } from "@/core/workspaces";
import { apply } from "./fixtures";

describe("panel width (spec 05-shell §2.3, decision 206)", () => {
  it("is unset at first and set, rounded and clamped by setPanelWidth", () => {
    expect(initialState.ui.panelWidth).toBeUndefined();
    expect(apply(initialState, { type: "setPanelWidth", width: 300.6 }).ui.panelWidth).toBe(301);
    expect(apply(initialState, { type: "setPanelWidth", width: 10 }).ui.panelWidth).toBe(
      PANEL_WIDTH.min,
    );
    expect(apply(initialState, { type: "setPanelWidth", width: 5000 }).ui.panelWidth).toBe(
      PANEL_WIDTH.max,
    );
  });

  it("returns the same state for the width in effect", () => {
    const set = apply(initialState, { type: "setPanelWidth", width: 320 });
    expect(apply(set, { type: "setPanelWidth", width: 320 })).toBe(set);
  });

  it("is a UI action", () => {
    expect(isUiAction({ type: "setPanelWidth", width: 320 })).toBe(true);
  });

  it("is clamped on load and refused when not a number", () => {
    const stored = (panelWidth: unknown) =>
      parseWorkspace({ tree: initialState.tree, ui: { ...initialState.ui, panelWidth } });
    const wide = stored(9999);
    expect(wide.ok && wide.state.ui.panelWidth).toBe(PANEL_WIDTH.max);
    const narrow = stored(1);
    expect(narrow.ok && narrow.state.ui.panelWidth).toBe(PANEL_WIDTH.min);
    expect(stored("wide").ok).toBe(false);
    const unset = parseWorkspace({ tree: initialState.tree, ui: initialState.ui });
    expect(unset.ok && unset.state.ui.panelWidth).toBeUndefined();
  });

  it("is kept on import, as the other device prefs", () => {
    const set = apply(initialState, { type: "setPanelWidth", width: 400 });
    expect(importedUi(set.ui).panelWidth).toBe(400);
  });

  it("is a device pref with the directory: clamped, folded into every slice, read back", () => {
    const device = deviceReducer({}, { type: "setPanelWidth", width: 9999 });
    expect(device.panelWidth).toBe(PANEL_WIDTH.max);
    expect(deviceReducer(device, { type: "setPanelWidth", width: PANEL_WIDTH.max })).toBe(device);
    const slice = apply(initialState, { type: "setPanelWidth", width: 300 });
    expect(withDevice(slice, device).ui.panelWidth).toBe(PANEL_WIDTH.max);
    expect(withDevice(slice, {}).ui.panelWidth).toBeUndefined();
    expect(parseDevicePrefs({ panelWidth: 320 }).panelWidth).toBe(320);
    expect(parseDevicePrefs({ panelWidth: "x" }).panelWidth).toBeUndefined();
  });

  it("clampPanelWidth holds the range", () => {
    expect(clampPanelWidth(PANEL_WIDTH.initial)).toBe(PANEL_WIDTH.initial);
    expect(clampPanelWidth(-1)).toBe(PANEL_WIDTH.min);
    expect(clampPanelWidth(Number.MAX_SAFE_INTEGER)).toBe(PANEL_WIDTH.max);
  });
});
