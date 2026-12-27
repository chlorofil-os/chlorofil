/**
 * The synthetic root of partial L4 access allows nothing (spec 06-persistence-sync §9.1: all its
 * capabilities are false): a card put under it could never be sent, so create, move, copy, reorder
 * and docking there are refused before the call, offline (roles unknown) and online alike, while
 * the cards shared with the caller stay editable.
 */
import { describe, expect, it } from "vitest";
import {
  CAPABILITY_KEYS,
  capabilitiesOf,
  ROOT_ID,
  SAVED_STATUS,
  type WorkspaceState,
} from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createSyncEngine } from "@/core/sync/engine";
import { dockProblem } from "@/core/rules";
import { apply, harness, registerTestTypes } from "../fixtures";
import { page, record, rig, settled } from "./engineRig";

registerTestTypes();

const SHARED = [
  record("s", "r1", { parentId: "elsewhere", title: "Shared" }),
  record("s1", "r1", { parentId: "s", title: "Inside" }),
  record("t", "r1", { parentId: "elsewhere", title: "Second", orderKey: "k" }),
];

/** The workspace a partial caller sees, read online, then again offline from the cache. */
async function shown(where: "online" | "offline"): Promise<WorkspaceState> {
  const store = createMemoryCacheStore();
  const first = rig({ shares: true });
  first.net.pull = () => Promise.resolve(page(SHARED, "c1"));
  const online = await createSyncEngine(first.transport, store).load();
  await settled();
  if (where === "online") {
    if (!online) throw new Error("nothing loaded");
    const access = { roles: { [ROOT_ID]: null, s: "editor", t: "editor" } } as const;
    return { ...online, sync: { ...SAVED_STATUS, access } };
  }
  const { transport } = rig({ ready: false });
  const loaded = await createSyncEngine(transport, store).load(new TypeError("offline"));
  if (!loaded) throw new Error("nothing loaded");
  return loaded;
}

describe.each(["offline", "online"] as const)("the synthetic root, %s", (where) => {
  it("has no capability", async () => {
    const caps = capabilitiesOf((await shown(where)).tree);
    expect(CAPABILITY_KEYS.filter((key) => caps[key])).toEqual([]);
  });

  it("refuses create, move in, copy in and reorder before the call", async () => {
    const { registry, store } = harness(await shown(where));
    const before = store.getState().tree;
    const calls = [
      ["workspace.card.create", { parentId: ROOT_ID }],
      ["workspace.card.move", { cardId: "s1", newParentId: ROOT_ID }],
      ["workspace.card.copy", { cardId: "s1", newParentId: ROOT_ID }],
      ["workspace.card.move", { cardId: "t", newParentId: ROOT_ID, index: 0 }],
    ] as const;
    const codes = calls.map(([tool, args]) => {
      const answer = registry.checkCall(tool, args, "ui");
      return answer === true ? "allowed" : answer.code;
    });
    expect(codes).toEqual(
      where === "online"
        ? ["readOnly", "readOnly", "readOnly", "readOnly"]
        : ["childrenClosed", "childrenClosed", "childrenClosed", "childrenLocked"],
    );
    for (const [tool, args] of calls) {
      expect((await registry.callTool(tool, args, "ui")).isError).toBe(true);
    }
    expect(store.getState().tree).toBe(before);
  });

  it("refuses docking, whose dock card would sit under it", async () => {
    const state = await shown(where);
    const problem = dockProblem(state.tree, "s");
    expect(problem).toMatchObject({ code: "readOnly", params: { cardId: ROOT_ID } });
    expect(apply(state, { type: "dock", id: "s" })).toBe(state);
  });

  it("still takes a card inside a shared card", async () => {
    const { registry } = harness(await shown(where));
    expect(registry.checkCall("workspace.card.create", { parentId: "s" }, "ui")).toBe(true);
    const made = await registry.callTool("workspace.card.create", { parentId: "s" }, "ui");
    expect(made.isError).not.toBe(true);
  });
});
