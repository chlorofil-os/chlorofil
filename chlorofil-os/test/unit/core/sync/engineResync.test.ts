/**
 * `resync` (spec 06-persistence-sync §9.1: a lost role rereads from no checkpoint) after the pull
 * it waits for failed.
 */
import { describe, expect, it } from "vitest";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createSyncEngine } from "@/core/sync/engine";
import { ProblemError } from "@/core/sync/problem";
import { registerTestTypes } from "../fixtures";
import { page, record, rig, ROOT, settled } from "./engineRig";

registerTestTypes();

describe("resync", () => {
  it("reads from none, and drops a lost card, when the pull it waited for failed", async () => {
    const { net, transport } = rig();
    const kept = record("a", "a1");
    net.pull = () => Promise.resolve(page([ROOT, kept, record("lost", "l1")], "c1"));
    const engine = createSyncEngine(transport, createMemoryCacheStore());
    let shown = await engine.load();
    engine.channel.listeners.add((state) => {
      shown = state;
    });
    let fail: (error: Error) => void = () => undefined;
    net.pull = (from) =>
      from === null
        ? Promise.resolve(page([ROOT, kept], "c9"))
        : new Promise((_resolve, reject) => {
            fail = reject;
          });
    const pulling = engine.refresh();
    const reread = engine.resync();
    fail(new ProblemError({ type: "about:blank", title: "Down", status: 503 }));
    await pulling;
    await reread;
    await settled();
    expect(net.pulls.at(-1)).toBeNull();
    expect(shown?.tree.children.map((c) => c.id)).toEqual(["a"]);
    engine.stop();
  });
});
