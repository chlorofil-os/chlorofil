/**
 * The two dock slots (spec 05-shell §1.4, plan decision 239): `ui.dockedCardId` beside the stage
 * and `ui.bottomDockedCardId` under it, each with its own card, a card in one slot at most, and
 * the docked-card rules holding for both.
 */
import { describe, expect, it } from "vitest";
import { linkTargetId, selectDockLinks, selectDockNode } from "@/core";
import { ROOT_ID } from "@/core/model";
import { keepsDock, selectDocked, selectDockSlot, selectZoomOutTarget } from "@/core/selectors";
import { parseWorkspace } from "@/core/validate";
import { apply, build, registerTestTypes } from "./fixtures";

registerTestTypes();

const start = () => build(["a", ROOT_ID], ["b", ROOT_ID], ["a1", "a"]);

describe("dock slots (spec 05-shell §1.4, decision 239)", () => {
  it("docks to the side by default and to the bottom by position, side by side", () => {
    const side = apply(start(), { type: "dock", id: "a" });
    const both = apply(side, { type: "dock", id: "b", position: "bottom" });
    expect(both.ui.dockedCardId).toBe("a");
    expect(both.ui.bottomDockedCardId).toBe("b");
    expect(selectDockSlot(both.ui, "a")).toBe("side");
    expect(selectDockSlot(both.ui, "b")).toBe("bottom");
    expect(selectDockSlot(both.ui, "a1")).toBeUndefined();
    expect(selectDocked(both.ui, "bottom")).toBe("b");
  });

  it("moves a card docked in the other slot instead of docking it twice", () => {
    const side = apply(start(), { type: "dock", id: "a" });
    const moved = apply(side, { type: "dock", id: "a", position: "bottom" });
    expect(moved.ui.dockedCardId).toBeUndefined();
    expect(moved.ui.bottomDockedCardId).toBe("a");
    expect(selectDockNode(moved.tree, "side")).toBeUndefined();
    expect(selectDockLinks(moved.tree, "bottom").map((l) => linkTargetId(l))).toEqual(["a"]);
    expect(selectDockSlot(moved, "a")).toBe("bottom");
    expect(apply(moved, { type: "dock", id: "a", position: "bottom" })).toBe(moved);
  });

  it("undocks the slot named, else the side slot, else the bottom one", () => {
    const both = apply(apply(start(), { type: "dock", id: "a" }), {
      type: "dock",
      id: "b",
      position: "bottom",
    });
    const noBottom = apply(both, { type: "undock", position: "bottom" });
    expect(noBottom.ui.bottomDockedCardId).toBeUndefined();
    expect(noBottom.ui.dockedCardId).toBe("a");
    const noSide = apply(both, { type: "undock" });
    expect(noSide.ui.dockedCardId).toBeUndefined();
    expect(noSide.ui.bottomDockedCardId).toBe("b");
    expect(apply(noSide, { type: "undock" }).ui.bottomDockedCardId).toBeUndefined();
  });

  it("never puts a bottom-docked card on the stage, and zooms out past it", () => {
    const docked = apply(start(), { type: "dock", id: "a", position: "bottom" });
    expect(apply(docked, { type: "focus", id: "a" })).toBe(docked);
    const inside = apply(docked, { type: "focus", id: "a1" });
    expect(selectZoomOutTarget(inside)).toBe(ROOT_ID);
  });

  it("moves the stage to the parent when the docked card held the focus", () => {
    const focused = apply(start(), { type: "focus", id: "a" });
    const docked = apply(focused, { type: "dock", id: "a", position: "bottom" });
    expect(docked.ui.focusId).toBe(ROOT_ID);
    expect(docked.ui.bottomDockedCardId).toBe("a");
  });

  it("drops a stored bottom card that is gone, keeping the side one", () => {
    const both = apply(apply(start(), { type: "dock", id: "a" }), {
      type: "dock",
      id: "b",
      position: "bottom",
    });
    expect(keepsDock(both.tree, both.ui, "bottom")).toBe(true);
    const stored = parseWorkspace({
      tree: both.tree,
      ui: { ...both.ui, bottomDockedCardId: "gone" },
    });
    expect(stored.ok && stored.state.ui.bottomDockedCardId).toBeUndefined();
    expect(stored.ok && stored.state.ui.dockedCardId).toBe("a");
  });

  it("refuses a stored bottom slot that is not a string and drops one equal to the side slot", () => {
    const base = apply(start(), { type: "dock", id: "a" });
    const stored = (bottomDockedCardId: unknown) =>
      parseWorkspace({ tree: base.tree, ui: { ...base.ui, bottomDockedCardId } });
    expect(stored(7).ok).toBe(false);
    const same = stored("a");
    expect(same.ok && same.state.ui.bottomDockedCardId).toBeUndefined();
  });
});
