/**
 * The `system` theme (spec 05-shell §6.3): `ui.theme` takes `system`, the store-only
 * `systemTheme` (`setSystemTheme`, set by core/browser/theme.ts from `prefers-color-scheme`) is
 * what it resolves to, `selectThemeMode` is the theme in effect; checked on load and in the
 * device prefs, and with the directory on the device's colour scheme lives beside the device
 * prefs, never saved.
 */
import { describe, expect, it } from "vitest";
import { isUiAction } from "@/core/access";
import { parseDevicePrefs } from "@/core/browser/workspaces";
import { ROOT_ID, type WorkspaceState } from "@/core/model";
import { selectThemeMode } from "@/core/selectors";
import { createStore } from "@/core/store";
import { parseWorkspace } from "@/core/validate";
import {
  createActiveProjection,
  createSliceStore,
  workspacesReducer,
  LOCAL_TENANT,
  LOCAL_USER,
  type WorkspacesState,
} from "@/core/workspaces";
import { apply, build, registerTestTypes } from "./fixtures";

registerTestTypes();

const T0 = "2026-10-27T08:00:00.000Z";

/** Workspaces A and B, both loaded, A active, the device prefs on. */
function twoWorkspaces(): WorkspacesState {
  return {
    me: LOCAL_USER,
    tenants: [LOCAL_TENANT],
    activeTenant: "local",
    active: "A",
    spaces: {
      A: { status: "loaded", state: build(["a1", ROOT_ID]) },
      B: { status: "loaded", state: build(["b1", ROOT_ID]) },
    },
    directory: [
      { id: "A", tenantId: "local", title: "A", createdAt: T0, openedAt: T0 },
      { id: "B", tenantId: "local", title: "B", createdAt: T0, openedAt: T0 },
    ],
    device: {},
  };
}

describe("selectThemeMode (spec 05-shell §6.3)", () => {
  it("is `ui.theme` for dark and light, whatever the device's scheme", () => {
    const s = build();
    expect(selectThemeMode(s)).toBe("dark");
    const light = apply(s, { type: "setTheme", theme: "light" });
    expect(selectThemeMode(light)).toBe("light");
    const lightDevice = apply(light, { type: "setSystemTheme", mode: "dark" });
    expect(selectThemeMode(lightDevice)).toBe("light");
    const darkOnLight = apply(s, { type: "setSystemTheme", mode: "light" });
    expect(selectThemeMode(darkOnLight)).toBe("dark");
  });

  it("follows the device's scheme for `system`; unknown = dark", () => {
    const system = apply(build(), { type: "setTheme", theme: "system" });
    expect(system.ui.theme).toBe("system");
    expect(selectThemeMode(system)).toBe("dark");
    const light = apply(system, { type: "setSystemTheme", mode: "light" });
    expect(selectThemeMode(light)).toBe("light");
    const dark = apply(light, { type: "setSystemTheme", mode: "dark" });
    expect(selectThemeMode(dark)).toBe("dark");
  });
});

describe("setSystemTheme (store-only)", () => {
  it("stores only `light`; dark clears the field, and no change keeps the state", () => {
    const s = build();
    expect(apply(s, { type: "setSystemTheme", mode: "dark" })).toBe(s);
    const light = apply(s, { type: "setSystemTheme", mode: "light" });
    expect(light.systemTheme).toBe("light");
    expect(light.ui).toBe(s.ui);
    expect(apply(light, { type: "setSystemTheme", mode: "light" })).toBe(light);
    expect("systemTheme" in apply(light, { type: "setSystemTheme", mode: "dark" })).toBe(false);
  });

  it("is a UI action and survives a workspace replace", () => {
    expect(isUiAction({ type: "setSystemTheme", mode: "light" })).toBe(true);
    const light = apply(build(), { type: "setSystemTheme", mode: "light" });
    const replaced = apply(light, { type: "replaceWorkspace", state: build(["x", ROOT_ID]) });
    expect(replaced.systemTheme).toBe("light");
  });
});

describe("`system` on load (spec 06-persistence-sync §2.2)", () => {
  it("loads dark, light and system; fails any other value", () => {
    const system = apply(build(), { type: "setTheme", theme: "system" });
    const loaded = parseWorkspace(JSON.parse(JSON.stringify(system)));
    expect(loaded.ok && loaded.state.ui.theme).toBe("system");
    const bad = parseWorkspace({ ...system, ui: { ...system.ui, theme: "auto" } });
    expect(bad).toEqual({ ok: false, error: "ui.theme is not dark, light or system" });
  });

  it("keeps `system` in the device prefs, drops unknown themes and the device's scheme", () => {
    expect(parseDevicePrefs({ theme: "system" })).toEqual({ theme: "system" });
    expect(parseDevicePrefs({ theme: "auto" })).toEqual({});
    expect(parseDevicePrefs({ theme: "light", systemTheme: "light" })).toEqual({ theme: "light" });
  });
});

describe("with the directory on (decision 106)", () => {
  it("sets the device's scheme beside the device prefs, seen by every slice, not in ui", () => {
    const root = createStore(workspacesReducer, twoWorkspaces());
    const store = createActiveProjection(root);
    store.dispatch({ type: "setTheme", theme: "system" });
    store.dispatch({ type: "setSystemTheme", mode: "light" });
    expect(root.getState().device).toEqual({ theme: "system", systemTheme: "light" });
    const a: WorkspaceState = store.getState();
    expect(a.ui.theme).toBe("system");
    expect("systemTheme" in a.ui).toBe(false);
    expect(selectThemeMode(a)).toBe("light");
    root.dispatch({ type: "activate", workspaceId: "B", at: T0 });
    expect(selectThemeMode(store.getState())).toBe("light");
    const raw = createSliceStore(root, "B", { raw: true });
    expect(raw.getState().systemTheme).toBeUndefined();
  });

  it("keeps the device's scheme when another tab's prefs arrive (`deviceSet`)", () => {
    const root = createStore(workspacesReducer, twoWorkspaces());
    root.dispatch({ type: "setSystemTheme", mode: "light" });
    root.dispatch({ type: "deviceSet", device: { theme: "system" } });
    expect(root.getState().device).toEqual({ theme: "system", systemTheme: "light" });
    expect(selectThemeMode(createActiveProjection(root).getState())).toBe("light");
  });
});
