/**
 * Zoom out from a card inside docked ones (spec 05-shell §1.4): a docked card is never the stage
 * card, so it goes past every docked ancestor to the first that is not.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { apply, build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

describe("zoom out past docked ancestors", () => {
  it("skips a docked parent and a docked grandparent", async () => {
    const state = apply(
      build(["top", ROOT_ID], ["mid", "top"], ["low", "mid"], ["inner", "low"]),
      { type: "dock", id: "mid" },
      { type: "dock", id: "low" },
      { type: "focus", id: "inner" },
    );
    const { store, registry } = harness(state);
    expect(store.getState().ui.focusId).toBe("inner");
    const result = await registry.callTool("workspace.nav.zoomOut", {}, "ui");
    expect(result.structuredContent).toEqual({ id: "top" });
    expect(store.getState().ui.focusId).toBe("top");
  });
});
