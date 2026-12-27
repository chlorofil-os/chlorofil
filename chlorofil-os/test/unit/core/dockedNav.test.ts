/**
 * Navigation to a docked card (spec 05-shell §1.4): the stage stays and the card's tab shows, by a
 * sibling step as by opening it.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID, selectDockActiveTargetId } from "@/core";
import { SAVED_STATUS } from "@/core/model";
import { apply, build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

/** Cards `a`, `b`, `c`, the stage on `a`; `b` and `c` docked, `c` the active tab. */
const docked = () =>
  apply(
    build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID]),
    { type: "focus", id: "a" },
    { type: "dock", id: "b" },
    { type: "dock", id: "c" },
  );

describe("a card in a dock tab behind another", () => {
  it("shows its tab when a sibling step reaches it", async () => {
    const { store, registry } = harness(docked());
    const result = await registry.callTool("workspace.nav.sibling", { offset: 1 }, "ui");
    expect(result.structuredContent).toEqual({ id: "b", docked: true });
    expect(selectDockActiveTargetId(store.getState().tree)).toBe("b");
    expect(store.getState().ui.focusId).toBe("a");
  });

  it("changes nothing when its tab shows already, so a viewer can step to it", async () => {
    const { store, registry } = harness(apply(docked(), { type: "activateDockTab", id: "b" }));
    const access = { roles: { [ROOT_ID]: "viewer" } } as const;
    store.dispatch({ type: "setSyncStatus", status: { ...SAVED_STATUS, access } });
    const { tree } = store.getState();
    const result = await registry.callTool("workspace.nav.sibling", { offset: 1 }, "ui");
    expect(result.structuredContent).toEqual({ id: "b", docked: true });
    const opened = await registry.callTool("workspace.nav.focus", { cardId: "b" }, "ui");
    expect(opened.structuredContent).toEqual({ id: "b", docked: true });
    expect(store.getState().tree).toBe(tree);
  });
});
