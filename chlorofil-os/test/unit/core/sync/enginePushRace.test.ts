/**
 * A push answer that arrives after the stream already brought something newer (spec
 * 06-persistence-sync §7.1 steps 3 and 5): the newer record stays.
 */
import { describe, expect, it } from "vitest";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createSyncEngine } from "@/core/sync/engine";
import { registerTestTypes } from "../fixtures";
import { applied, edited, page, record, rig, ROOT, type Sent, settled } from "./engineRig";

registerTestTypes();

const event = (rev: string, title: string) =>
  JSON.stringify({ data: { ...record("a", rev), title } });

/** An engine whose edit "Mine" of `a` is in flight; `answer` resolves its push. */
async function inFlight() {
  const { net, transport } = rig({ streams: true });
  net.pull = () => Promise.resolve(page([ROOT, record("a", "a1")], "c1"));
  const engine = createSyncEngine(transport, createMemoryCacheStore());
  let shown = await engine.load();
  engine.channel.listeners.add((state) => {
    shown = state;
  });
  engine.start();
  await settled();
  let resolve: (body: unknown) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  net.push = () =>
    new Promise((done, refuse) => {
      resolve = done;
      reject = refuse;
    });
  shown = edited(shown, "a", "Mine");
  engine.save(shown);
  await settled();
  const batch: readonly Sent[] = net.sent.at(-1) ?? [];
  return {
    net,
    engine,
    batch,
    answer: async (body: unknown) => {
      resolve(body);
      await settled();
    },
    fail: async (error: Error) => {
      reject(error);
      await settled();
    },
    title: () => shown?.tree.children[0]?.title,
  };
}

describe("a late push answer", () => {
  it("applied: does not replace the newer record of the stream", async () => {
    const { net, engine, batch, answer, title } = await inFlight();
    net.stream?.card(event("a2", "Mine"), "e2");
    net.stream?.card(event("a3", "Theirs"), "e3");
    await answer(applied(batch, () => "a2"));
    expect(title()).toBe("Theirs");
    engine.stop();
  });

  it("applied on a retry whose first answer was lost: the newer pulled record stays", async () => {
    const { net, engine, batch, fail, title } = await inFlight();
    await fail(new TypeError("offline"));
    net.pull = () => Promise.resolve(page([{ ...record("a", "a3"), title: "Theirs" }], "c3"));
    net.push = () => Promise.resolve(applied(batch, () => "a2"));
    engine.online();
    await settled();
    expect(net.sent.map((b) => b.map((m) => m.mutationId))).toEqual([
      batch.map((m) => m.mutationId),
      batch.map((m) => m.mutationId),
    ]);
    expect(title()).toBe("Theirs");
    engine.stop();
  });

  it("conflict: does not replace the newer record of the stream", async () => {
    const { net, engine, batch, answer, title } = await inFlight();
    net.stream?.card(event("a2", "Theirs"), "e2");
    net.stream?.card(event("a3", "Theirs again"), "e3");
    await answer({
      applied: [],
      conflicts: batch.map((m) => ({
        mutationId: m.mutationId,
        current: { ...record("a", "a2"), title: "Theirs" },
      })),
      rejected: [],
    });
    expect(title()).toBe("Theirs again");
    engine.stop();
  });
});
