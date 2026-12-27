/**
 * Display numbers follow the live children (spec 01-model §2): a card archived in place, so with
 * its parent's child order unchanged, has none, and gets one again when it is restored.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { selectDisplayNumber } from "@/core/selectors";
import { build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

describe("the number of the last child", () => {
  it("goes when the card is archived and comes back with it", async () => {
    const { store, registry } = harness(
      build(["p", ROOT_ID, "project"], ["a", "p"], ["b", "p"], ["in", "b"]),
    );
    const number = (id: string) => selectDisplayNumber(store.getState().tree, id);
    const before = { a: number("a"), b: number("b"), in: number("in") };
    expect(before.b).not.toBe("");
    const args = { cardId: "b" };
    const archived = await registry.callTool("workspace.card.archive", args, "ui");
    expect(archived.isError).toBeFalsy();
    expect(number("b")).toBe("");
    expect(number("a")).toBe(before.a);
    expect(number("in")).not.toBe(before.in);
    const restored = await registry.callTool("workspace.card.restore", args, "ui");
    expect(restored.isError).toBeFalsy();
    expect({ a: number("a"), b: number("b"), in: number("in") }).toEqual(before);
  });
});
