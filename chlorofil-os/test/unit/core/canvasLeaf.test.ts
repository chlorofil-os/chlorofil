/**
 * Leaf children of a canvas (decisions 156, 254): rows under it, so `workspace.card.setPosition`
 * places its tiles where the shells draw them, without the leaves, and gives a leaf no cell.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { apply, build, card, harness, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const state = () =>
  apply(build(["c", ROOT_ID], ["row", "c", "entry"], ["tile", "c"]), {
    type: "setData",
    id: "c",
    data: { layout: "canvas" },
    stamp: STAMP,
  });

describe("setPosition beside a leaf", () => {
  it("keeps the cell the tile is drawn at on the axis left out", async () => {
    const { store, registry } = harness(state());
    const args = { cardId: "tile", y: 3 };
    const result = await registry.callTool("workspace.card.setPosition", args, "ui");
    expect(result.structuredContent).toMatchObject({ id: "tile", x: 0, y: 3 });
    expect(card(store.getState(), "c").data).toMatchObject({
      layoutOptions: { positions: { tile: { x: 0, y: 3 } } },
    });
  });

  it("is refused for the leaf itself", () => {
    const { registry } = harness(state());
    const refusal = registry.checkCall("workspace.card.setPosition", { cardId: "row", x: 1 }, "ui");
    expect(refusal).toMatchObject({ code: "layoutFixed", params: { cardId: "row" } });
  });
});
