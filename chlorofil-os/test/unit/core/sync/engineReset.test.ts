/**
 * The reset of the sync engine (spec 06-persistence-sync §7.1 step 7): shadow and checkpoint are
 * read again from none and replaced as a whole, so what shows never shrinks to nothing or to a part
 * of the workspace meanwhile, and edits made meanwhile keep their base.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryCacheStore } from "@/core/sync/cache";
import type { SyncMode } from "@/core/sync/connection";
import { createSyncEngine } from "@/core/sync/engine";
import type { Persisted } from "@/core/sync/persisted";
import { ProblemError } from "@/core/sync/problem";
import { registerTestTypes } from "../fixtures";
import { applied, edited, page, record, rig, ROOT, settled } from "./engineRig";

registerTestTypes();

const DOWN = new ProblemError({ type: "about:blank", title: "Down", status: 503 });
const A = record("a", "a1", { title: "Alpha" });
const B = record("b", "b1", { title: "Beta", orderKey: "W" });

let running: SyncMode | null = null;
afterEach(() => {
  running?.stop();
  running = null;
});

/** An engine that loaded root, `a` and `b` over an L3 (and L4) stream, and what it delivers. */
async function started(levels: { shares?: boolean } = {}) {
  const { net, transport } = rig({ streams: true, ...levels });
  net.pull = () => Promise.resolve(page([ROOT, A, B], "c1"));
  const store = createMemoryCacheStore();
  const engine = createSyncEngine(transport, store);
  running = engine;
  let shown: Persisted | null = await engine.load();
  engine.channel.listeners.add((state) => {
    shown = state;
  });
  engine.start();
  await settled();
  return {
    net,
    engine,
    store,
    save: (state: Persisted) => {
      shown = state;
      engine.save(state);
    },
    state: () => shown,
    titles: () => shown?.tree.children.map((c) => c.title),
  };
}

/** A promise resolved by hand. */
function later<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("a reset", () => {
  it("whose pull fails keeps showing the workspace at L4", async () => {
    const { net, titles, state } = await started({ shares: true });
    net.pull = () => Promise.reject(DOWN);
    net.stream?.reset();
    await settled();
    expect(net.pulls.at(-1)).toBeNull();
    expect(titles()).toEqual(["Alpha", "Beta"]);
    expect(state()?.tree.title).toBe("Workspace");
  });

  it("is read from none again on a reload, and drops what the server no longer has", async () => {
    const { net, store, engine } = await started();
    net.pull = () => Promise.reject(DOWN);
    net.stream?.reset();
    await settled();
    engine.stop();

    const again = rig();
    again.net.pull = () => Promise.resolve(page([ROOT, A], "c9"));
    const next = createSyncEngine(again.transport, store);
    running = next;
    const loaded = await next.load();
    expect(again.net.pulls).toEqual([null]);
    expect(loaded?.tree.children.map((c) => c.title)).toEqual(["Alpha"]);
  });
});

describe("a reset during a pull", () => {
  it("reads everything again instead of adding the late page to nothing", async () => {
    const { net, engine, titles } = await started();
    const slow = later<unknown>();
    net.pull = (from) =>
      from === null
        ? Promise.resolve(page([ROOT, { ...A, rev: "a2", title: "Alpha 2" }, B], "c9"))
        : slow.promise;
    const pulling = engine.refresh();
    net.stream?.reset();
    slow.resolve(page([B], "c2"));
    await pulling;
    await settled();
    expect(net.pulls.at(-1)).toBeNull();
    expect(titles()).toEqual(["Alpha 2", "Beta"]);
  });

  it("keeps a stream event that came between its pages", async () => {
    const { net, titles } = await started();
    const second = later<unknown>();
    net.pull = (from) =>
      from === null ? Promise.resolve(page([ROOT, A], "p1", true)) : second.promise;
    net.stream?.reset();
    await settled();
    net.stream?.card(JSON.stringify({ data: { ...A, rev: "a3", title: "Alpha 3" } }), "e3");
    second.resolve(page([B], "p2"));
    await settled();
    expect(net.pulls.slice(-2)).toEqual([null, "p1"]);
    expect(titles()).toEqual(["Alpha 3", "Beta"]);
  });
});

describe("an edit made just after a reset", () => {
  it("is pushed against the rev it was made from", async () => {
    const { net, save, state } = await started();
    const slow = later<unknown>();
    net.pull = () => slow.promise;
    net.push = () => new Promise(() => undefined);
    net.stream?.reset();
    save(edited(state(), "a", "Mine"));
    slow.resolve(page([ROOT, A, B], "c9"));
    await settled();
    expect(net.sent.flat().map((m) => [m.record.id, m.baseRev])).toEqual([["a", "a1"]]);
  });

  it("stays shown while the workspace is read again", async () => {
    const { net, save, state, titles } = await started();
    net.push = (batch) => Promise.resolve(applied(batch, () => "a2"));
    const slow = later<unknown>();
    net.pull = () => slow.promise;
    net.stream?.reset();
    save(edited(state(), "a", "Mine"));
    await settled();
    slow.resolve(page([ROOT, { ...A, rev: "a2", title: "Mine" }, B], "c9"));
    await settled();
    expect(titles()).toEqual(["Mine", "Beta"]);
  });

  it("is not undone by a page that holds the client's own earlier rev", async () => {
    const { net, save, state, titles } = await started();
    const revs = ["a2", "a3"];
    net.push = (batch) => Promise.resolve(applied(batch, () => revs.shift() ?? "a9"));
    const slow = later<unknown>();
    net.pull = () => slow.promise;
    net.stream?.reset();
    save(edited(state(), "a", "First"));
    await settled();
    save(edited(state(), "a", "Second"));
    await settled();
    slow.resolve(page([ROOT, { ...A, rev: "a2", title: "First" }, B], "c9"));
    await settled();
    expect(titles()).toEqual(["Second", "Beta"]);
  });
});
