/**
 * Device prefs kept in `ui` (spec 01-model §1, 05-shell §6.2, decisions 118, 216, 265): single-key
 * shortcuts on or off (`setSingleKeys`, the action of the shell's `ui.singleKeys.set`), the debug
 * modes (`setDebugMode`, of `ui.debug.set`) and the tool approvals (`setToolApproval`, of
 * `ui.toolApprovals.set`), checked on load and kept across an import.
 */
import { describe, expect, it } from "vitest";
import { importedUi } from "@/core/exportImport";
import { parseWorkspace } from "@/core/validate";
import { withDebugMode, withToolApproval } from "@/core/devicePrefs";
import { parseDevicePrefs } from "@/core/browser/workspaces";
import { apply, build, registerTestTypes } from "./fixtures";

registerTestTypes();

describe("setSingleKeys (spec 05-shell §6.2)", () => {
  it("stores only `false`; turning them back on clears the field", () => {
    const s = build();
    expect(s.ui.singleKeys).toBeUndefined();
    const off = apply(s, { type: "setSingleKeys", on: false });
    expect(off.ui.singleKeys).toBe(false);
    const on = apply(off, { type: "setSingleKeys", on: true });
    expect("singleKeys" in on.ui).toBe(false);
  });

  it("returns the same state when nothing changes", () => {
    const s = build();
    expect(apply(s, { type: "setSingleKeys", on: true })).toBe(s);
    const off = apply(s, { type: "setSingleKeys", on: false });
    expect(apply(off, { type: "setSingleKeys", on: false })).toBe(off);
  });
});

describe("ui.singleKeys on load and import (spec 06-persistence-sync §2.2, §3)", () => {
  it("loads `false`, fails any other value", () => {
    const off = apply(build(), { type: "setSingleKeys", on: false });
    const loaded = parseWorkspace(JSON.parse(JSON.stringify(off)));
    expect(loaded.ok && loaded.state.ui.singleKeys).toBe(false);
    const bad = parseWorkspace({ ...off, ui: { ...off.ui, singleKeys: true } });
    expect(bad).toEqual({ ok: false, error: "ui.singleKeys is not false" });
  });

  it("is kept by an import, as the theme is", () => {
    const off = apply(build(), { type: "setSingleKeys", on: false });
    expect(importedUi(off.ui).singleKeys).toBe(false);
    expect("singleKeys" in importedUi(build().ui)).toBe(false);
  });
});

describe("setDebugMode (decision 216)", () => {
  it("turns a mode on and off; none left drops the field", () => {
    const s = build();
    expect(s.ui.debugModes).toBeUndefined();
    const on = apply(s, { type: "setDebugMode", mode: "grid", on: true });
    expect(on.ui.debugModes).toEqual(["grid"]);
    const off = apply(on, { type: "setDebugMode", mode: "grid", on: false });
    expect("debugModes" in off.ui).toBe(false);
  });

  it("returns the same state when nothing changes", () => {
    const s = build();
    expect(apply(s, { type: "setDebugMode", mode: "grid", on: false })).toBe(s);
    const on = apply(s, { type: "setDebugMode", mode: "grid", on: true });
    expect(apply(on, { type: "setDebugMode", mode: "grid", on: true })).toBe(on);
  });

  it("withDebugMode keeps the same array when unchanged", () => {
    const modes = withDebugMode(undefined, "grid", true);
    expect(withDebugMode(modes, "grid", true)).toBe(modes);
    expect(withDebugMode(modes, "grid", false)).toBeUndefined();
  });
});

describe("ui.debugModes on load, import and device prefs (decision 216)", () => {
  it("is checked on load and kept across an import", () => {
    const on = apply(build(), { type: "setDebugMode", mode: "grid", on: true });
    const loaded = parseWorkspace(on);
    expect(loaded.ok && loaded.state.ui.debugModes).toEqual(["grid"]);
    const bad = parseWorkspace({ ...on, ui: { ...on.ui, debugModes: ["nope"] } });
    expect(bad).toEqual({ ok: false, error: "ui.debugModes is not an array of debug modes" });
    expect(importedUi(on.ui).debugModes).toEqual(["grid"]);
  });

  it("device prefs keep only known modes", () => {
    expect(parseDevicePrefs({ debugModes: ["grid", "x"] }).debugModes).toEqual(["grid"]);
    expect("debugModes" in parseDevicePrefs({ debugModes: ["x"] })).toBe(false);
  });
});

describe("setToolApproval and ui.toolApprovals (decision 265)", () => {
  it("adds, sorts, removes and omits when empty", () => {
    const s = build();
    expect(s.ui.toolApprovals).toBeUndefined();
    const one = apply(s, {
      type: "setToolApproval",
      key: "external:workspace.card.rename",
      allowed: true,
    });
    expect(one.ui.toolApprovals).toEqual(["external:workspace.card.rename"]);
    expect(
      apply(one, {
        type: "setToolApproval",
        key: "external:workspace.card.rename",
        allowed: true,
      }),
    ).toBe(one);
    const two = apply(one, {
      type: "setToolApproval",
      key: "assistant:workspace.card.move",
      allowed: true,
    });
    expect(two.ui.toolApprovals).toEqual([
      "assistant:workspace.card.move",
      "external:workspace.card.rename",
    ]);
    const cleared = apply(
      apply(two, { type: "setToolApproval", key: "assistant:workspace.card.move", allowed: false }),
      { type: "setToolApproval", key: "external:workspace.card.rename", allowed: false },
    );
    expect("toolApprovals" in cleared.ui).toBe(false);
    expect(withToolApproval(undefined, "external:x", false)).toBeUndefined();
  });

  it("validates string array, drops invalid keys, keeps on import", () => {
    const on = apply(build(), {
      type: "setToolApproval",
      key: "external:workspace.card.rename",
      allowed: true,
    });
    const bad = parseWorkspace({ ...on, ui: { ...on.ui, toolApprovals: "bad" } });
    expect(bad).toEqual({ ok: false, error: "ui.toolApprovals is not a string array" });
    const filtered = parseWorkspace({
      ...on,
      ui: { ...on.ui, toolApprovals: ["external:workspace.card.rename", "invalid", "ui:x"] },
    });
    expect(filtered.ok && filtered.state.ui.toolApprovals).toEqual([
      "external:workspace.card.rename",
    ]);
    expect(importedUi(on.ui).toolApprovals).toEqual(["external:workspace.card.rename"]);
  });
});
