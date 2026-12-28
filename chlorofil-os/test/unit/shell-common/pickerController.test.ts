/**
 * The card picker's controller (spec 05-shell §4.5): the refused rows, the active and the lit row,
 * the keys, and the call a chosen row makes.
 */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { selectParent } from "@/core/selectors";
import { createPickerController } from "@/shell-common/pickerController";
import { shellConfigOf } from "@/shell-common/strings";
import type { PickerRequest } from "@/shell-common/tools/ui";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

/** A started picker over root > a, b, c (c in b); `at` is a row's index by card. */
function pickerOf(request: PickerRequest = { mode: "move", cardId: "a" }) {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID], ["c", "b"]));
  const close = vi.fn();
  const picker = createPickerController(
    { store, registry, layout: DEFAULT_LAYOUT_OPTIONS, config: shellConfigOf() },
    request,
    close,
  );
  const at = (id: string) => picker.snapshot().rows.findIndex((row) => row.id === id);
  return { store, registry, picker, close, at, stop: picker.start() };
}

describe("the card picker's controller (spec 05-shell §4.5)", () => {
  it("lists every card, refuses the current parent and starts on the first enabled row", () => {
    const { picker, at } = pickerOf();
    const { rows, active, lit } = picker.snapshot();
    expect(rows.map((row) => row.id)).toEqual([ROOT_ID, "a", "b", "c"]);
    expect(rows[at(ROOT_ID)]?.reason).not.toBeNull();
    expect(rows[at("a")]?.reason).not.toBeNull();
    expect(rows[at("c")]?.indent).toBe(12 + 2 * 16);
    expect([active, lit]).toEqual([at("b"), at("b")]);
  });

  it("lights the hovered row, and makes it active only when enabled", () => {
    const { picker, at } = pickerOf();
    picker.hover(at("c"));
    expect(picker.snapshot()).toMatchObject({ active: at("c"), lit: at("c") });
    picker.hover(at("a"));
    expect(picker.snapshot()).toMatchObject({ active: at("c"), lit: at("a") });
    const { rows } = picker.snapshot();
    picker.hover(null);
    expect(picker.snapshot().lit).toBe(at("c"));
    expect(picker.snapshot().rows).toBe(rows);
  });

  it("moves over enabled rows with the keys and tells the row to show", () => {
    const { picker, at } = pickerOf();
    expect(picker.key("ArrowDown")).toEqual({ handled: true, shown: at("c") });
    expect(picker.key("Home")).toEqual({ handled: true, shown: at("b") });
    expect(picker.key("x")).toEqual({ handled: false });
  });

  it("switches the mode with an arrow key, which offers the current parent", () => {
    const { picker, at } = pickerOf();
    expect(picker.modeKey("Enter")).toBeNull();
    expect(picker.modeKey("ArrowRight")).toBe("copy");
    expect(picker.snapshot().mode).toBe("copy");
    expect(picker.snapshot().rows[at(ROOT_ID)]?.reason).toBeNull();
  });

  it("shows a refused row's reason, and the next filter text clears it", async () => {
    const { picker, close, at } = pickerOf();
    picker.click(at("a"));
    await flush();
    expect(picker.snapshot().error).toBe(picker.snapshot().rows[at("a")]?.reason);
    expect(close).not.toHaveBeenCalled();
    picker.setQuery("no such card");
    expect(picker.snapshot()).toMatchObject({ error: "", rows: [] });
  });

  it("makes the call on Enter and closes", async () => {
    const { store, picker, close } = pickerOf();
    picker.key("Enter");
    await flush();
    expect(selectParent(store.getState().tree, "a")?.id).toBe("b");
    expect(close).toHaveBeenCalledOnce();
  });

  it("follows the workspace while started", async () => {
    const { registry, picker, at, stop } = pickerOf();
    await registry.callTool("workspace.card.delete", { cardId: "c" }, "ui");
    expect(at("c")).toBe(-1);
    stop();
  });
});
