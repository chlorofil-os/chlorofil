/**
 * A created card's title (spec 01-model §3, decision 275): `workspace.card.create` with a title
 * gives the card that title in its one `addChild`, also when the initial data locks it (§5).
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { selectNode } from "@/core/selectors";
import { apply, build, harness, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

describe("created card titles", () => {
  it("a create with locked initial data keeps its title", () => {
    const { store, registry } = harness(build(["p", ROOT_ID, "project"]));
    const result = registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, type: "latch", title: "Sealed", data: { shut: true } },
      "ui",
    );
    expect(result.isError).toBeFalsy();
    const id = (result.structuredContent as { id: string }).id;
    const node = selectNode(store.getState().tree, id);
    expect(node?.title).toBe("Sealed");
    expect(node?.autoTitle).toBe(false);
    expect(node?.data).toEqual({ shut: true });
  });

  it("a create without a title keeps the suggested, automatic title", () => {
    const { store, registry } = harness(build(["p", ROOT_ID, "project"]));
    const result = registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, type: "latch", data: { shut: true } },
      "ui",
    );
    const id = (result.structuredContent as { id: string }).id;
    expect(selectNode(store.getState().tree, id)?.autoTitle).toBe(true);
  });

  it("addChild trims a given title and ignores a blank one", () => {
    const state = apply(
      build(),
      { type: "addChild", id: "a", parentId: ROOT_ID, title: "  Kept  ", stamp: STAMP },
      { type: "addChild", id: "b", parentId: ROOT_ID, title: "   ", stamp: STAMP },
    );
    expect(selectNode(state.tree, "a")).toMatchObject({ title: "Kept", autoTitle: false });
    expect(selectNode(state.tree, "b")?.autoTitle).toBe(true);
  });
});
