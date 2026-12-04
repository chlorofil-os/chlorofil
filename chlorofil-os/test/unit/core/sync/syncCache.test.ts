/**
 * The sync cache as records (spec 06-persistence-sync §1.1, decision 268): what a change writes
 * and deletes (`syncBatch`), the outbox order kept across writes (`outboxOrder`), the state rebuilt
 * from the records (`cachedSync`), the batched writer (`createCacheMirror`), and the engine on an
 * in-memory `CacheStore`: a reload offline resumes the pending outbox, and a failed write shows in
 * the status (`cacheFailed`) until a full rewrite succeeds.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createdStamps, ROOT_ID, type SyncStatus, UNSTAMPED } from "@/core/model";
import {
  type CacheBatch,
  type CacheStore,
  createCacheMirror,
  createMemoryCacheStore,
} from "@/core/sync/cache";
import type { ServerRecord, WireCard } from "@/core/sync/diff";
import { createSyncEngine, hasSyncCache, type SyncTransport } from "@/core/sync/engine";
import type { Pending } from "@/core/sync/outbox";
import type { Persisted } from "@/core/sync/persisted";
import { cachedSync, outboxOrder, type SyncImage, syncBatch } from "@/core/sync/syncCache";
import { registerTestTypes } from "../fixtures";

registerTestTypes();

afterEach(() => {
  vi.useRealTimers();
});

/** A live wire record of card `id` under root, with `fields` on top. */
function wire(id: string, fields: Partial<WireCard> = {}): WireCard {
  return {
    id,
    parentId: ROOT_ID,
    orderKey: "V",
    type: "container",
    title: id,
    autoTitle: false,
    data: {},
    capabilities: {},
    ...createdStamps(UNSTAMPED),
    ...fields,
  };
}

const at = (record: WireCard, rev: string): ServerRecord => ({ ...record, rev });

const ROOT = at(
  wire(ROOT_ID, {
    parentId: null,
    orderKey: "",
    title: "Workspace",
    capabilities: { canDelete: false, canResize: false, canMove: false },
  }),
  "r0",
);

const pending = (mutationId: string, record: WireCard, sent = false): Pending => ({
  mutationId,
  baseRev: null,
  base: null,
  record,
  ...(sent ? { sent: true as const } : {}),
});

/** A sync image of `shadow` and `outbox`, its order fresh. */
function image(
  shadow: readonly ServerRecord[],
  outbox: readonly Pending[] = [],
  checkpoint: string | null = "c1",
): SyncImage {
  return {
    checkpoint,
    title: null,
    ui: null,
    shadow: new Map(shadow.map((r) => [r.id, r])),
    outbox,
    order: outboxOrder(new Map(), outbox),
  };
}

const keys = (batch: CacheBatch) => ({
  clear: batch.clear,
  put: [...batch.put.keys()].sort(),
  remove: [...batch.remove].sort(),
});

/** Lets the queued microtasks (the mirror's flushes) run. */
async function ticks(n = 50): Promise<void> {
  for (let i = 0; i < n; i++) await Promise.resolve();
}

describe("outboxOrder (decision 268)", () => {
  const a = pending("a", wire("x"));
  const b = pending("b", wire("y"));
  const c = pending("c", wire("z"));

  it("numbers a fresh outbox in order and keeps the numbers of entries still in place", () => {
    const first = outboxOrder(new Map(), [a, b, c]);
    expect([...first]).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
    const d = pending("d", wire("w"));
    expect([...outboxOrder(first, [b, c, d])]).toEqual([
      ["b", 2],
      ["c", 3],
      ["d", 4],
    ]);
  });

  it("renumbers only what falls out of order", () => {
    const first = outboxOrder(new Map(), [a, b, c]);
    expect([...outboxOrder(first, [b, a, c])]).toEqual([
      ["b", 2],
      ["a", 4],
      ["c", 5],
    ]);
  });
});

describe("syncBatch (decision 268)", () => {
  const a = at(wire("a"), "r1");
  const b = at(wire("b"), "r1");

  it("without a previous image: clears and writes every record", () => {
    const next = image([ROOT, a], [pending("m1", wire("c"))]);
    expect(keys(syncBatch(null, next))).toEqual({
      clear: true,
      put: ["checkpoint", "o:m1", "s:a", "s:root", "title", "ui"],
      remove: [],
    });
  });

  it("writes only the changed card and deletes the one gone", () => {
    const prev = image([ROOT, a, b]);
    const a2 = at(wire("a", { title: "A2" }), "r2");
    const next: SyncImage = {
      ...prev,
      shadow: new Map([
        [ROOT.id, ROOT],
        [a.id, a2],
      ]),
    };
    expect(keys(syncBatch(prev, next))).toEqual({ clear: false, put: ["s:a"], remove: ["s:b"] });
    expect(syncBatch(prev, next).put.get("s:a")).toBe(a2);
  });

  it("an unchanged image writes nothing; a new checkpoint writes only it", () => {
    const prev = image([ROOT, a]);
    expect(keys(syncBatch(prev, prev))).toEqual({ clear: false, put: [], remove: [] });
    expect(keys(syncBatch(prev, { ...prev, checkpoint: "c2" }))).toEqual({
      clear: false,
      put: ["checkpoint"],
      remove: [],
    });
  });

  it("writes an outbox entry when it changes or moves, deletes it once settled", () => {
    const m1 = pending("m1", wire("a", { title: "A2" }));
    const m2 = pending("m2", wire("b", { title: "B2" }));
    const prev = image([ROOT, a, b], [m1, m2]);
    const sent = { ...m1, sent: true as const };
    const marked: SyncImage = {
      ...prev,
      outbox: [sent, m2],
      order: outboxOrder(prev.order, [sent, m2]),
    };
    expect(keys(syncBatch(prev, marked))).toEqual({ clear: false, put: ["o:m1"], remove: [] });
    const settled: SyncImage = {
      ...marked,
      outbox: [m2],
      order: outboxOrder(marked.order, [m2]),
    };
    expect(keys(syncBatch(marked, settled))).toEqual({ clear: false, put: [], remove: ["o:m1"] });
  });
});

describe("cachedSync (decision 268)", () => {
  it("rebuilds the shadow, checkpoint, title, ui and the outbox in its order", async () => {
    const store = createMemoryCacheStore();
    const m1 = pending("m1", wire("a", { title: "A2" }), true);
    const m2 = pending("m2", wire("b"));
    const m3 = pending("m3", wire("a", { title: "A3" }));
    const first = image([ROOT, at(wire("a"), "r1")], [m1, m2, m3]);
    const reordered = { ...first, outbox: [m2, m1, m3], title: "Ws", ui: { theme: "dark" } };
    const next = { ...reordered, order: outboxOrder(first.order, reordered.outbox) };
    await store.write(syncBatch(null, first));
    await store.write(syncBatch(first, next));
    const cached = cachedSync(await store.read());
    expect(cached?.state.checkpoint).toBe("c1");
    expect([...(cached?.state.shadow.keys() ?? [])].sort()).toEqual(["a", ROOT_ID]);
    expect(cached?.state.outbox.map((p) => p.mutationId)).toEqual(["m2", "m1", "m3"]);
    expect(cached?.state.outbox[1]).toEqual(m1);
    expect(cached?.title).toBe("Ws");
    expect(cached?.ui).toEqual({ theme: "dark" });
    expect(cached?.image && keys(syncBatch(cached.image, cached.image))).toEqual({
      clear: false,
      put: [],
      remove: [],
    });
  });

  it("no records: no cache", () => {
    expect(cachedSync(new Map())).toBeNull();
  });
});

describe("createCacheMirror (decision 268)", () => {
  type Image = Readonly<Record<string, number>>;
  const diff = (prev: Image | null, next: Image): CacheBatch => ({
    clear: prev === null,
    put: new Map(Object.entries(next).filter(([k, v]) => prev?.[k] !== v)),
    remove: new Set(Object.keys(prev ?? {}).filter((k) => !(k in next))),
  });

  it("batches the syncs of one turn into one write", async () => {
    const memory = createMemoryCacheStore();
    const writes: CacheBatch[] = [];
    const store: CacheStore = { ...memory, write: (b) => (writes.push(b), memory.write(b)) };
    const mirror = createCacheMirror(store, diff, () => undefined);
    mirror.seed({ a: 1 });
    mirror.sync({ a: 2 });
    mirror.sync({ a: 2, b: 1 });
    mirror.sync({ b: 2 });
    await mirror.settled();
    expect(writes.map(keys)).toEqual([{ clear: false, put: ["b"], remove: ["a"] }]);
    expect([...(await memory.read())]).toEqual([["b", 2]]);
  });

  it("a failed write sets failed() and the next sync rewrites everything", async () => {
    const memory = createMemoryCacheStore();
    let refuse = true;
    const writes: CacheBatch[] = [];
    const store: CacheStore = {
      ...memory,
      write: (b) => {
        writes.push(b);
        return refuse ? Promise.reject(new Error("QuotaExceededError")) : memory.write(b);
      },
    };
    const changes: boolean[] = [];
    const mirror = createCacheMirror(store, diff, () => changes.push(mirror.failed()));
    mirror.seed({ a: 1, b: 1 });
    mirror.sync({ a: 2, b: 1 });
    await mirror.settled();
    expect(mirror.failed()).toBe(true);
    refuse = false;
    mirror.sync({ a: 3, b: 1 });
    await mirror.settled();
    expect(writes.slice(1).map(keys)).toEqual([{ clear: true, put: ["a", "b"], remove: [] }]);
    expect(mirror.failed()).toBe(false);
    expect(changes).toEqual([true, false]);
  });
});

/** An L2 transport serving `records` on pull; pushes never answer (they stay in flight). */
function transport(records: readonly ServerRecord[], online = true): SyncTransport {
  return {
    ready: () => online,
    connect: () => Promise.reject(new TypeError("offline")),
    publishSchemas: () => undefined,
    loginUrl: () => undefined,
    imports: () => false,
    streams: () => false,
    shares: () => false,
    workspaceTitle: () => Promise.resolve(null),
    limits: () => ({}),
    pull: () => Promise.resolve({ changes: records, checkpoint: "c1", hasMore: false }),
    push: () => new Promise(() => undefined),
    importWorkspace: () => Promise.resolve(true),
    createDocument: () => Promise.resolve(true),
    openStream: () => Promise.resolve(() => undefined),
  };
}

/** `state` (a load's result: null fails the test) with card `id` renamed to `title`. */
function renamed(state: Persisted | null, id: string, title: string): Persisted {
  if (!state) throw new Error("nothing loaded");
  return {
    ...state,
    tree: {
      ...state.tree,
      children: state.tree.children.map((c) => (c.id === id ? { ...c, title } : c)),
    },
  };
}

describe("the engine on a CacheStore (decision 268)", () => {
  const records = [ROOT, at(wire("a", { title: "Alpha" }), "r1")];

  it("a reload offline shows the unsent edit, still pending", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const store = createMemoryCacheStore();
    expect(await hasSyncCache(store)).toBe(false);
    const first = createSyncEngine(transport(records), store);
    const loaded = await first.load();
    expect(loaded?.tree.children.map((c) => c.title)).toEqual(["Alpha"]);
    first.save(renamed(loaded, "a", "Alpha offline"));
    await ticks();
    expect(await hasSyncCache(store)).toBe(true);

    const second = createSyncEngine(transport([], false), store);
    const reloaded = await second.load(new TypeError("offline"));
    expect(reloaded?.tree.children.map((c) => c.title)).toEqual(["Alpha offline"]);
    const statuses: SyncStatus[] = [];
    second.channel.onStatus((s) => statuses.push(s));
    expect(statuses.at(-1)).toMatchObject({ state: "offline", pending: 1 });
    expect(statuses.at(-1)?.cacheFailed).toBeUndefined();
  });

  it("a failed cache write shows as cacheFailed until a write succeeds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const memory = createMemoryCacheStore();
    let refuse = true;
    const store: CacheStore = {
      ...memory,
      write: (b) => (refuse ? Promise.reject(new Error("QuotaExceededError")) : memory.write(b)),
    };
    const engine = createSyncEngine(transport(records), store);
    const statuses: SyncStatus[] = [];
    engine.channel.onStatus((s) => statuses.push(s));
    const loaded = await engine.load();
    await ticks();
    expect(statuses.at(-1)?.cacheFailed).toBe(true);
    refuse = false;
    engine.save(renamed(loaded, "a", "Alpha 2"));
    await ticks();
    expect(statuses.at(-1)?.cacheFailed).toBeUndefined();
    const cached = cachedSync(await memory.read());
    expect(cached?.state.shadow.size).toBe(2);
    expect(cached?.state.outbox).toHaveLength(1);
  });
});
