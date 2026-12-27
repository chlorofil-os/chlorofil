/**
 * "Keep mine" on a reorder conflict (spec 06-persistence-sync §7.2: the place, `(parentId,
 * orderKey)`, is one field): the held order key is queued again against the server's rev.
 */
import { describe, expect, it } from "vitest";
import type { SyncStatus } from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createSyncEngine } from "@/core/sync/engine";
import { registerTestTypes } from "../fixtures";
import { page, record, rig, ROOT, settled } from "./engineRig";

registerTestTypes();

describe("keep mine", () => {
  it("puts a reordered card back in the place it was given here", async () => {
    const { net, transport } = rig();
    const cards = [
      record("a", "a1", { orderKey: "K" }),
      record("b", "b1", { orderKey: "V" }),
      record("c", "c1", { orderKey: "g" }),
    ];
    net.pull = () => Promise.resolve(page([ROOT, ...cards], "c1"));
    const engine = createSyncEngine(transport, createMemoryCacheStore());
    const statuses: SyncStatus[] = [];
    engine.channel.onStatus((s) => statuses.push(s));
    let shown = await engine.load();
    engine.channel.listeners.add((state) => {
      shown = state;
    });
    const order = () => shown?.tree.children.map((c) => c.id);
    if (!shown) throw new Error("nothing loaded");

    net.push = (batch) =>
      Promise.resolve({
        applied: [],
        conflicts: batch.map((m) => ({
          mutationId: m.mutationId,
          current: record("a", "a2", { orderKey: "Z" }),
        })),
        rejected: [],
      });
    const [a, b, c] = shown.tree.children;
    if (!a || !b || !c) throw new Error("three cards");
    shown = { ...shown, tree: { ...shown.tree, children: [b, c, a] } };
    engine.save(shown);
    await settled();
    expect(statuses.at(-1)?.conflicts).toMatchObject([{ id: "a", fields: ["place"] }]);
    expect(order()).toEqual(["b", "a", "c"]);

    net.push = () => new Promise(() => undefined);
    engine.resolveConflict("a", "mine");
    await settled();
    expect(order()).toEqual(["b", "c", "a"]);
    expect(net.sent.at(-1)?.map((m) => [m.record.id, m.baseRev])).toEqual([["a", "a2"]]);
    engine.stop();
  });
});
