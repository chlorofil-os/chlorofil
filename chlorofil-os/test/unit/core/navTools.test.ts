/**
 * Open and Zoom out against `canResize` (spec 05-shell §4.8, decision 119): `workspace.nav.focus`
 * with `open` and `workspace.nav.zoomOut` refuse `notResizable` for a card that cannot change size;
 * without `open` the focus tool still reaches it, and root stays `atTop`.
 */
import { describe, expect, it } from "vitest";
import { createCommandRegistry } from "@/core/commands";
import { ROOT_ID } from "@/core/model";
import { createStore } from "@/core/store";
import { registerNavTools } from "@/core/tools/navTools";
import { reducer } from "@/core/workspace";
import { apply, build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

/** A registry over `a` (a container) and `s` (`still`: `canResize` off), focused on `focus`. */
function setup(focus: string = ROOT_ID) {
  const state = apply(build(["a", ROOT_ID], ["s", ROOT_ID, "still"]), { type: "focus", id: focus });
  const store = createStore(reducer, state);
  const registry = createCommandRegistry(store);
  registerNavTools(registry, {
    back: () => undefined,
    forward: () => undefined,
    canGoBack: () => false,
    canGoForward: () => false,
  });
  return { store, registry };
}

/** The refusal code of `checkCall`, or true. */
const check = (registry: ReturnType<typeof setup>["registry"], tool: string, args = {}) => {
  const allowed = registry.checkCall(tool, args, "ui");
  return allowed === true ? true : allowed.code;
};

describe("workspace.nav.focus with open (spec 05-shell §4.8)", () => {
  it("refuses notResizable for a card with canResize off, with its direction", () => {
    const { registry } = setup();
    const allowed = registry.checkCall("workspace.nav.focus", { cardId: "s", open: true }, "ui");
    expect(allowed).toMatchObject({
      code: "notResizable",
      params: { cardId: "s", direction: "in" },
    });
    expect(check(registry, "workspace.nav.focus", { cardId: "a", open: true })).toBe(true);
  });

  it("without open still reaches every card, root included", async () => {
    const { store, registry } = setup("a");
    expect(check(registry, "workspace.nav.focus", { cardId: "s" })).toBe(true);
    expect(check(registry, "workspace.nav.focus", { cardId: ROOT_ID })).toBe(true);
    await registry.callTool("workspace.nav.focus", { cardId: "s" }, "ui");
    expect(store.getState().ui.focusId).toBe("s");
  });

  it("a refused open changes nothing", async () => {
    const { store, registry } = setup();
    const result = await registry.callTool(
      "workspace.nav.focus",
      { cardId: "s", open: true },
      "ui",
    );
    expect(result.isError).toBe(true);
    expect(store.getState().ui.focusId).toBe(ROOT_ID);
  });
});

describe("workspace.nav.zoomOut (spec 05-shell §4.8)", () => {
  it("is atTop at root and notResizable on a focused card with canResize off", () => {
    expect(check(setup().registry, "workspace.nav.zoomOut")).toBe("atTop");
    const allowed = setup("s").registry.checkCall("workspace.nav.zoomOut", {}, "ui");
    expect(allowed).toMatchObject({ code: "notResizable", params: { direction: "out" } });
  });

  it("zooms out of a card that may resize", async () => {
    const { store, registry } = setup("a");
    await registry.callTool("workspace.nav.zoomOut", {}, "ui");
    expect(store.getState().ui.focusId).toBe(ROOT_ID);
  });
});

describe("workspace.nav.focus on a leaf (spec 05-shell §2.10, decision 156)", () => {
  it("focuses the leaf's parent and names the leaf to reveal", () => {
    const { store, registry } = harness(build(["f", ROOT_ID, "form"], ["e", "f", "entry"]));
    const result = registry.callToolSync("workspace.nav.focus", { cardId: "e" }, "ui");
    expect(result.structuredContent).toEqual({ id: "f", reveal: "e" });
    expect(store.getState().ui.focusId).toBe("f");
  });
});
