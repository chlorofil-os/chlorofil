/**
 * A deleted workspace in document mode (spec 06-persistence-sync §7.3, §9.6, decision 320): a `GET`
 * or `PUT …/document` refused 410 `workspace-gone` stops the mode for good (no poll or push again,
 * saves ignored), clears its device cache and reports `gone: "deleted"`; a 403 `not-member` is
 * `gone: "lost"` and keeps the cache.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID, type SyncStatus } from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createDocumentMode, type DocumentTransport } from "@/core/sync/document";
import type { Persisted } from "@/core/sync/persisted";
import { ProblemError } from "@/core/sync/problem";
import { build, registerTestTypes } from "../fixtures";

registerTestTypes();

const GONE = {
  type: "urn:chlorofil:problem:workspace-gone",
  title: "Workspace deleted",
  status: 410,
};
const NOT_MEMBER = {
  type: "urn:chlorofil:problem:not-member",
  title: "Not a member of this tenant",
  status: 403,
};

const BASE = build(["a", ROOT_ID]);
const DOC: Persisted = { tree: BASE.tree, ui: BASE.ui };

/** `DOC` with card `a` titled `title`. */
function renamed(title: string): Persisted {
  return {
    ...DOC,
    tree: {
      ...DOC.tree,
      children: DOC.tree.children.map((c) => (c.id === "a" ? { ...c, title } : c)),
    },
  };
}

/** A transport serving `DOC` until `refuse` is called; GETs reject and PUTs answer with it. */
function transport() {
  const calls = { gets: 0, puts: 0 };
  let refusal: typeof GONE | null = null;
  const t: DocumentTransport = {
    ready: () => true,
    connect: () => Promise.resolve(),
    publishSchemas: () => undefined,
    loginUrl: () => undefined,
    imports: () => false,
    getDocument: () => {
      calls.gets++;
      if (refusal) return Promise.reject(new ProblemError(refusal));
      return Promise.resolve({ body: DOC, etag: '"e1"' });
    },
    putDocument: () => {
      calls.puts++;
      return Promise.resolve(refusal ? { refused: refusal } : { etag: '"e2"' });
    },
    importDocument: () => Promise.resolve({ etag: '"e2"' }),
  };
  return {
    t,
    calls,
    refuse: (problem: typeof GONE) => {
      refusal = problem;
    },
  };
}

/** Lets the mode's promises and the cache mirror's writes settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 5));
}

describe("410 workspace-gone in document mode (decision 320)", () => {
  it("a poll's 410 stops the mode, clears the cache and ignores every later save", async () => {
    const store = createMemoryCacheStore();
    const { t, calls, refuse } = transport();
    const mode = createDocumentMode(t, store);
    const statuses: SyncStatus[] = [];
    mode.channel.onStatus((s) => statuses.push(s));
    await mode.load();
    mode.save(renamed("Alpha 2"));
    await settle();
    expect((await store.read()).size).toBeGreaterThan(0);

    refuse(GONE);
    await mode.refresh();
    await settle();
    expect(statuses.at(-1)).toMatchObject({ gone: "deleted", state: "error", pending: 0 });
    expect((await store.read()).size).toBe(0);

    const before = { ...calls };
    mode.save(renamed("Alpha 3"));
    mode.tick();
    await mode.refresh();
    await settle();
    expect(calls).toEqual(before);
    expect((await store.read()).size).toBe(0);
  });

  it("a PUT refused 410 is the same stop", async () => {
    const store = createMemoryCacheStore();
    const { t, calls, refuse } = transport();
    const mode = createDocumentMode(t, store);
    const statuses: SyncStatus[] = [];
    mode.channel.onStatus((s) => statuses.push(s));
    await mode.load();
    await settle();
    refuse(GONE);
    mode.save(renamed("Alpha 2"));
    await settle();
    expect(statuses.at(-1)?.gone).toBe("deleted");
    const puts = calls.puts;
    mode.save(renamed("Alpha 3"));
    await settle();
    expect(calls.puts).toBe(puts);
  });

  it("gone at load loads nothing", async () => {
    const store = createMemoryCacheStore();
    const { t, refuse } = transport();
    refuse(GONE);
    const mode = createDocumentMode(t, store);
    const statuses: SyncStatus[] = [];
    mode.channel.onStatus((s) => statuses.push(s));
    expect(await mode.load()).toBeNull();
    await settle();
    expect(statuses.at(-1)?.gone).toBe("deleted");
  });

  it("403 not-member is lost access: gone lost, the device cache stays", async () => {
    const store = createMemoryCacheStore();
    const { t, refuse } = transport();
    const mode = createDocumentMode(t, store);
    const statuses: SyncStatus[] = [];
    mode.channel.onStatus((s) => statuses.push(s));
    await mode.load();
    mode.save(renamed("Alpha 2"));
    await settle();
    refuse(NOT_MEMBER);
    await mode.refresh();
    await settle();
    expect(statuses.at(-1)?.gone).toBe("lost");
    expect((await store.read()).size).toBeGreaterThan(0);
  });
});
