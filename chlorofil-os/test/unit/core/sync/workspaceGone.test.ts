/**
 * A deleted workspace on the sync path (spec 06-persistence-sync §7.1, §9.6, decisions 300, 314):
 * a pull's 410 is told apart by its problem type (`checkpoint-expired` resets, `workspace-gone`
 * rejects), and a `workspace-gone` stops the engine for good: its device cache is cleared, the
 * status says `gone: "deleted"`, and nothing is ever re-created or pushed under that id; a 403
 * `not-member` is `gone: "lost"` and keeps the cache.
 */
import { describe, expect, it } from "vitest";
import type { HttpClient } from "@/core/browser/httpClient";
import { createSyncTransport } from "@/core/browser/syncTransport";
import { createdStamps, ROOT_ID, type SyncStatus, UNSTAMPED } from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import type { ServerRecord, WireCard } from "@/core/sync/diff";
import { createSyncEngine, goneOf, type SyncTransport } from "@/core/sync/engine";
import type { Persisted } from "@/core/sync/persisted";
import { ProblemError } from "@/core/sync/problem";
import { registerTestTypes } from "../fixtures";

registerTestTypes();

const GONE = new ProblemError({
  type: "urn:chlorofil:problem:workspace-gone",
  title: "Workspace deleted",
  status: 410,
});
const NOT_MEMBER = new ProblemError({
  type: "urn:chlorofil:problem:not-member",
  title: "Not a member of this tenant",
  status: 403,
});

/** A live wire record of card `id` under root at `rev`. */
function record(id: string, rev: string, fields: Partial<WireCard> = {}): ServerRecord {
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
    rev,
  };
}

const RECORDS = [
  record(ROOT_ID, "r0", {
    parentId: null,
    orderKey: "",
    title: "Workspace",
    capabilities: { canDelete: false, canResize: false, canMove: false },
  }),
  record("a", "r1", { title: "Alpha" }),
];

/** A local state to save once gone (never validated: a gone engine ignores saves). */
const LOCAL_EDIT = {
  tree: { id: ROOT_ID, title: "Workspace", type: "container", data: {}, children: [] },
  ui: {},
} as unknown as Persisted;

/** An L2 transport whose pull serves `RECORDS` until `refusal` is set, then rejects with it. */
function transport() {
  const calls = { pulls: 0, pushes: 0, creates: 0, imports: 0 };
  let refusal: ProblemError | null = null;
  const t: SyncTransport = {
    ready: () => true,
    connect: () => Promise.resolve(),
    publishSchemas: () => undefined,
    loginUrl: () => undefined,
    imports: () => false,
    streams: () => false,
    shares: () => false,
    workspaceTitle: () => Promise.resolve(null),
    limits: () => ({}),
    pull: () => {
      calls.pulls++;
      if (refusal) return Promise.reject(refusal);
      return Promise.resolve({ changes: RECORDS, checkpoint: "c1", hasMore: false });
    },
    push: () => {
      calls.pushes++;
      return refusal ? Promise.reject(refusal) : new Promise(() => undefined);
    },
    importWorkspace: () => {
      calls.imports++;
      return Promise.resolve(true);
    },
    createDocument: () => {
      calls.creates++;
      return Promise.resolve(true);
    },
    openStream: () => Promise.resolve(() => undefined),
  };
  return {
    t,
    calls,
    refuse: (error: ProblemError) => {
      refusal = error;
    },
  };
}

/** `state` with card `a` titled `title`. */
function renamed(state: Persisted | null, title: string): Persisted {
  if (!state) throw new Error("nothing loaded");
  return {
    ...state,
    tree: {
      ...state.tree,
      children: state.tree.children.map((c) => (c.id === "a" ? { ...c, title } : c)),
    },
  };
}

/** Lets the engine's promises and the cache mirror's writes settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 5));
}

describe("410 workspace-gone on the sync path (decision 314)", () => {
  it("410 workspace-gone drops the local copy, no re-seed", async () => {
    const store = createMemoryCacheStore();
    const { t, calls, refuse } = transport();
    const engine = createSyncEngine(t, store);
    const statuses: SyncStatus[] = [];
    engine.channel.onStatus((s) => statuses.push(s));
    const loaded = await engine.load();
    expect(loaded?.tree.children.map((c) => c.title)).toEqual(["Alpha"]);
    engine.save(renamed(loaded, "Alpha 2"));
    await settle();
    expect((await store.read()).size).toBeGreaterThan(0);

    refuse(GONE);
    await engine.refresh();
    await settle();
    expect(statuses.at(-1)).toMatchObject({ gone: "deleted", state: "error", pending: 0 });
    expect((await store.read()).size).toBe(0);

    const before = { ...calls };
    engine.save(renamed(loaded, "Alpha 3"));
    engine.tick();
    await engine.refresh();
    await engine.resync();
    engine.start();
    await settle();
    expect(calls).toEqual(before);
    expect(calls.creates).toBe(0);
    expect(calls.imports).toBe(0);
    expect((await store.read()).size).toBe(0);
  });

  it("a workspace gone at load loads nothing and is never created from the local tree", async () => {
    const store = createMemoryCacheStore();
    const { t, calls, refuse } = transport();
    refuse(GONE);
    const engine = createSyncEngine(t, store);
    const statuses: SyncStatus[] = [];
    engine.channel.onStatus((s) => statuses.push(s));
    expect(await engine.load()).toBeNull();
    engine.save(LOCAL_EDIT);
    await settle();
    expect(statuses.at(-1)?.gone).toBe("deleted");
    expect(calls.creates).toBe(0);
    expect(calls.pushes).toBe(0);
    expect((await store.read()).size).toBe(0);
  });

  it("an L3 stream's root tombstone pulls at once, and the pull's 410 drops the workspace", async () => {
    const store = createMemoryCacheStore();
    const { t, calls, refuse } = transport();
    let card: ((data: string, id: string) => void) | undefined;
    const streaming: SyncTransport = {
      ...t,
      streams: () => true,
      openStream: (_checkpoint, handlers) => {
        card = handlers.card;
        return Promise.resolve(() => undefined);
      },
    };
    const engine = createSyncEngine(streaming, store);
    const statuses: SyncStatus[] = [];
    engine.channel.onStatus((s) => statuses.push(s));
    await engine.load();
    engine.start();
    await settle();
    expect(card).toBeDefined();
    const pulls = calls.pulls;

    refuse(GONE);
    card?.(JSON.stringify({ data: { id: ROOT_ID, deleted: true, rev: "r9" } }), "e9");
    await settle();
    expect(calls.pulls).toBeGreaterThan(pulls);
    expect(statuses.at(-1)).toMatchObject({ gone: "deleted", state: "error" });
    expect((await store.read()).size).toBe(0);
  });

  it("403 not-member is lost access: gone lost, the device cache stays", async () => {
    const store = createMemoryCacheStore();
    const { t, refuse } = transport();
    const engine = createSyncEngine(t, store);
    const statuses: SyncStatus[] = [];
    engine.channel.onStatus((s) => statuses.push(s));
    await engine.load();
    await settle();
    refuse(NOT_MEMBER);
    await engine.refresh();
    await settle();
    expect(statuses.at(-1)?.gone).toBe("lost");
    expect((await store.read()).size).toBeGreaterThan(0);
  });

  it("goneOf reads only workspace-gone and not-member", () => {
    expect(goneOf(GONE)).toBe("deleted");
    expect(goneOf(NOT_MEMBER)).toBe("lost");
    expect(
      goneOf(
        new ProblemError({
          type: "urn:chlorofil:problem:checkpoint-expired",
          title: "Checkpoint expired",
          status: 410,
        }),
      ),
    ).toBeNull();
    expect(goneOf(new TypeError("offline"))).toBeNull();
  });
});

describe("a pull's 410 by problem type (decision 314)", () => {
  /** A client whose every request answers `status` with Problem `type`. */
  const answering = (status: number, type: string) =>
    ({
      wsPath: "/workspaces/w1",
      caps: () => null,
      request: () =>
        Promise.resolve(
          new Response(JSON.stringify({ type, title: type, status }), {
            status,
            headers: { "Content-Type": "application/problem+json" },
          }),
        ),
    }) as unknown as HttpClient;

  it("checkpoint-expired is an expired checkpoint (the engine resets)", async () => {
    const t = createSyncTransport(answering(410, "urn:chlorofil:problem:checkpoint-expired"));
    expect(await t.pull("c1", 10)).toBe("expired");
  });

  it("workspace-gone rejects with its ProblemError", async () => {
    const t = createSyncTransport(answering(410, "urn:chlorofil:problem:workspace-gone"));
    const error = await t.pull("c1", 10).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProblemError);
    expect(goneOf(error)).toBe("deleted");
  });
});
