/**
 * The drop rules (spec 03-views §4, plan decision 247): the call a drop on a dock card makes.
 */
import { describe, expect, it } from "vitest";
import { DOCK_BOTTOM_ID, DOCK_SIDE_ID, ROOT_ID } from "@/core";
import { dropPlan } from "@/shell-common/drop";
import { apply, build, registerTestTypes, registerDockType } from "../core/fixtures";

registerTestTypes();
registerDockType();

/** The tree of a workspace with `x` undocked, `y` docked at the side and `z` at the bottom. */
function withDocks() {
  return apply(
    build(["x", ROOT_ID], ["y", ROOT_ID], ["z", ROOT_ID]),
    { type: "dock", id: "y" },
    { type: "dock", id: "z", position: "bottom" },
  ).tree;
}

describe("a drop on a dock card (decision 247)", () => {
  it("docks the dropped card in that slot instead of moving it into the dock card", () => {
    const tree = withDocks();
    expect(dropPlan(tree, "x", DOCK_SIDE_ID, "dock", "nest", false)).toEqual({
      tool: "ui.card.dock",
      args: { cardId: "x" },
    });
    expect(dropPlan(tree, "x", DOCK_BOTTOM_ID, "dock", "nest", false)).toEqual({
      tool: "ui.card.dock",
      args: { cardId: "x", position: "bottom" },
    });
  });

  it("plans nothing for an Alt-drop (a copy)", () => {
    expect(dropPlan(withDocks(), "x", DOCK_SIDE_ID, "dock", "nest", true)).toBeUndefined();
  });
});
