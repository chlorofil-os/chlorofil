/**
 * Positions among a card's children (spec 01-model §4, 05-shell §4.9) count its live children: the
 * dock slot's own card at root is none of them, so a card put at a position lands there with a
 * card docked too.
 */
import { describe, expect, it } from "vitest";
import { liveChildren, ROOT_ID, type WorkspaceState } from "@/core/model";
import { apply, build, harness, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

/** `a` docked (so the slot's card is a child of root), then `b` and `c` added. */
const state = () =>
  apply(
    build(["a", ROOT_ID]),
    { type: "dock", id: "a" },
    { type: "addChild", id: "b", parentId: ROOT_ID, stamp: STAMP },
    { type: "addChild", id: "c", parentId: ROOT_ID, stamp: STAMP },
  );

const order = (of: WorkspaceState) => liveChildren(of.tree).map((c) => c.id);

describe("a position beside the dock's own card", () => {
  it("puts a copy right after its source", async () => {
    const { store, registry } = harness(state());
    const copied = await registry.callTool("workspace.card.copy", { cardId: "b" }, "ui");
    const { id } = copied.structuredContent as { id: string };
    expect(order(store.getState())).toEqual(["a", "b", id, "c"]);
  });

  it("puts a card moved to the end last", async () => {
    const { store, registry } = harness(state());
    const args = { cardId: "a", newParentId: ROOT_ID, index: 2 };
    await registry.callTool("workspace.card.move", args, "ui");
    expect(order(store.getState())).toEqual(["b", "c", "a"]);
  });
});
