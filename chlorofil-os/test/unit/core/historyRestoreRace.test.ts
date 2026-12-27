/**
 * `workspace.card.history.restore` from the backend's history (spec 07-commands §7.3, decision 304):
 * the version loads while the workspace goes on, so the card is checked and written as it is once
 * the version is here; its place stays the one it has then.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import { ROOT_ID } from "@/core/model";
import { selectNode, selectParent } from "@/core/selectors";
import { createStore } from "@/core/store";
import { registerHistoryTools } from "@/core/tools/historyTools";
import { reducer, type WorkspaceAction } from "@/core/workspace";
import { build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VERSION = { title: "Before", autoTitle: false, data: {}, capabilities: {} };

/** Restores card `a` of `box`, dispatching `meanwhile` before the version arrives. */
async function restore(meanwhile: WorkspaceAction) {
  const store = createStore(reducer, build(["box", ROOT_ID], ["other", ROOT_ID], ["a", "box"]));
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, { audit });
  let arrive: (version: typeof VERSION) => void = () => undefined;
  registerHistoryTools(registry, audit, () => ({
    available: () => true,
    list: () => Promise.resolve([]),
    version: () =>
      new Promise((resolve) => {
        arrive = resolve;
      }),
  }));
  const args = { cardId: "a", entryId: "rev-1" };
  const call = registry.callTool("workspace.card.history.restore", args, "ui");
  await Promise.resolve();
  store.dispatch(meanwhile);
  arrive(VERSION);
  return { result: await call, state: store.getState() };
}

describe("restoring a version while the workspace changes", () => {
  it("keeps the place the card was moved to", async () => {
    const { result, state } = await restore({
      type: "move",
      id: "a",
      newParentId: "other",
      index: 0,
      stamp: STAMP,
    });
    expect(result.isError).toBeFalsy();
    expect(card(state, "a").title).toBe("Before");
    expect(selectParent(state.tree, "a")?.id).toBe("other");
  });

  it("leaves a card deleted meanwhile deleted", async () => {
    const { result, state } = await restore({ type: "delete", id: "a" });
    expect(result.isError).toBe(true);
    expect(selectNode(state.tree, "a")).toBeUndefined();
  });

  it("changes nothing when an edit made it the version already", async () => {
    const { result } = await restore({ type: "rename", id: "a", title: "Before", stamp: STAMP });
    expect(result.structuredContent).toEqual({ id: "a", restored: false });
  });
});
