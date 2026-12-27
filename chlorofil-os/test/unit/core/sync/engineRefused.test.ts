/**
 * A push refused for the caller, not its content (401, 403), at L3 (spec 06-persistence-sync §1.3):
 * the refusal is the status, and the next poll tick pulls and pushes again although the stream
 * stayed open, as an L2 poll does. Refused content (400, 413) is engineBatch.test.ts.
 */
import { describe, expect, it } from "vitest";
import type { SyncStatus } from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createSyncEngine } from "@/core/sync/engine";
import { ProblemError } from "@/core/sync/problem";
import { registerTestTypes } from "../fixtures";
import { applied, edited, page, record, rig, ROOT, settled } from "./engineRig";

registerTestTypes();

describe("a refused push while the stream is open", () => {
  for (const status of [401, 403]) {
    it(`goes out again on the next tick after a ${String(status)}`, async () => {
      const { net, transport } = rig({ streams: true });
      net.pull = () => Promise.resolve(page([ROOT, record("a", "a1"), record("b", "b1")], "c1"));
      const engine = createSyncEngine(transport, createMemoryCacheStore());
      const statuses: SyncStatus[] = [];
      engine.channel.onStatus((s) => statuses.push(s));
      const loaded = await engine.load();
      engine.start();
      await settled();
      net.push = () =>
        Promise.reject(new ProblemError({ type: "about:blank", title: "Refused", status }));
      const first = edited(loaded, "a", "A2");
      engine.save(first);
      await settled();
      expect(statuses.at(-1)?.state).toBe("error");
      expect(net.stream).not.toBeNull();

      net.push = (batch) => Promise.resolve(applied(batch));
      engine.save(edited(first, "b", "B2"));
      engine.tick();
      await settled();
      expect(net.sent.at(-1)?.map((m) => m.record.id)).toEqual(["a", "b"]);
      expect(statuses.at(-1)).toMatchObject({ state: "saved", pending: 0 });
      engine.stop();
    });
  }

  it("does not pull on a tick while the stream is open and nothing failed", async () => {
    const { net, transport } = rig({ streams: true });
    net.pull = () => Promise.resolve(page([ROOT], "c1"));
    const engine = createSyncEngine(transport, createMemoryCacheStore());
    await engine.load();
    engine.start();
    await settled();
    const pulls = net.pulls.length;
    engine.tick();
    await settled();
    expect(net.pulls).toHaveLength(pulls);
    engine.stop();
  });
});
