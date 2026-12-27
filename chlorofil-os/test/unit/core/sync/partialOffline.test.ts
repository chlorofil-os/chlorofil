/**
 * An offline start with partial L4 access (spec 06-persistence-sync §7.1 step 1, §9.1): the cached
 * cards show under the synthetic root although the capabilities are unknown, and saving there
 * deletes nothing.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createSyncEngine } from "@/core/sync/engine";
import { registerTestTypes } from "../fixtures";
import { edited, page, record, rig, settled } from "./engineRig";

registerTestTypes();

const SHARED = [
  record("s", "r1", { parentId: "elsewhere", title: "Shared" }),
  record("s1", "r1", { parentId: "s", title: "Inside" }),
];

describe("offline start without a readable root", () => {
  it("shows the cached cards, and an edit queues only itself", async () => {
    const store = createMemoryCacheStore();
    const first = rig({ shares: true });
    first.net.pull = () => Promise.resolve(page(SHARED, "c1"));
    const online = createSyncEngine(first.transport, store);
    expect((await online.load())?.tree.children.map((c) => c.id)).toEqual(["s"]);
    await settled();

    const { net, transport } = rig({ ready: false, shares: true });
    const engine = createSyncEngine(transport, store);
    const loaded = await engine.load(new TypeError("offline"));
    expect(loaded?.tree.id).toBe(ROOT_ID);
    expect(loaded?.tree.children.map((c) => c.title)).toEqual(["Shared"]);

    engine.save(edited(loaded, "s1", "Edited"));
    net.ready = true;
    net.connect = () => Promise.resolve();
    engine.online();
    await settled();
    expect(net.sent.flat().map((m) => [m.record.id, m.record.deleted])).toEqual([
      ["s1", undefined],
    ]);
    engine.stop();
  });

  it("still loads nothing from a cache that holds no workspace", async () => {
    const { transport } = rig({ ready: false });
    const engine = createSyncEngine(transport, createMemoryCacheStore());
    expect(await engine.load(new TypeError("offline"))).toBeNull();
    engine.stop();
  });
});
