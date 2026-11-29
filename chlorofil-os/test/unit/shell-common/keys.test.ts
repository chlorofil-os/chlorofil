/**
 * The keyboard shortcuts' controller (spec 05-shell §2.6, plan decision 229): the window's key
 * controller runs only while started, with the panel's floating state and the stage's zoom out.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { createPanelState } from "@/core/panel";
import type { ShellContext } from "@/shell-common/controller";
import { createKeysController } from "@/shell-common/keyController";
import { shellConfigOf } from "@/shell-common/strings";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The globals the key controller touches, as a bare event target (Node has no DOM). */
function stubPage(): EventTarget {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  vi.stubGlobal("document", { querySelector: () => null });
  vi.stubGlobal(
    "Element",
    class {
      readonly stub = true;
    },
  );
  return target;
}

/** A keydown with `key` and no modifier. */
function keydown(key: string): Event {
  return Object.assign(new Event("keydown", { cancelable: true }), {
    key,
    code: "",
    repeat: false,
    isComposing: false,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
  });
}

/** A keys controller over a workspace focused on card `a`. */
function keysOf(floating: boolean) {
  const page = stubPage();
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const layout = DEFAULT_LAYOUT_OPTIONS;
  const shell: ShellContext = { store, registry, layout, config: shellConfigOf() };
  const state = createPanelState(store, layout, true);
  vi.spyOn(state, "get").mockReturnValue({ ...state.get(), floating });
  const zoomOut = vi.fn();
  const keys = createKeysController(shell, { panel: { state }, stage: { zoomOut } });
  return { page, keys, zoomOut, registry };
}

describe("keys controller", () => {
  it("has no presentation state and attaches nothing until started", () => {
    const { page, keys, zoomOut } = keysOf(false);
    expect(keys.snapshot()).toBeNull();
    page.dispatchEvent(keydown("Escape"));
    expect(zoomOut).not.toHaveBeenCalled();
  });

  it("zooms out the stage's way on Escape while started, not after the stop", async () => {
    const { page, keys, zoomOut, registry } = keysOf(false);
    await registry.callTool("workspace.nav.focus", { cardId: "a" }, "ui");
    const stop = keys.start();
    const first = keydown("Escape");
    page.dispatchEvent(first);
    expect(zoomOut).toHaveBeenCalledTimes(1);
    expect(first.defaultPrevented).toBe(true);
    stop();
    page.dispatchEvent(keydown("Escape"));
    expect(zoomOut).toHaveBeenCalledTimes(1);
  });

  it("leaves Escape to the floating panel first", async () => {
    const { page, keys, zoomOut, registry } = keysOf(true);
    await registry.callTool("workspace.nav.focus", { cardId: "a" }, "ui");
    const stop = keys.start();
    page.dispatchEvent(keydown("Escape"));
    expect(zoomOut).not.toHaveBeenCalled();
    stop();
  });
});
