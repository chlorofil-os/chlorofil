/**
 * `ui.toolApprovals` never leaves the device (decision 265): stripped from PUT bodies in
 * document mode / `HttpStorageAdapter`, and local approvals are kept when adopting a server
 * document (ignoring any `toolApprovals` planted by the server).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttpStorageAdapter } from "@/core/browser/http";
import { ROOT_ID } from "@/core/model";
import type { CacheStore } from "@/core/sync/connection";
import { createDocumentMode, type DocumentTransport } from "@/core/sync/document";
import type { Persisted } from "@/core/sync/persisted";
import { apply, build, registerTestTypes } from "../fixtures";

registerTestTypes();

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Memory-backed `CacheStore` for document-mode tests. */
function memoryCache(initial: unknown = null): CacheStore {
  let value = initial;
  return {
    read: () => value,
    write: (next) => {
      value = next;
    },
  };
}

/** Stubs `localStorage`, `window` and `document` for `HttpStorageAdapter` tests in Node. */
function stubBrowserGlobals(initialStorage: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initialStorage));
  vi.stubGlobal("localStorage", {
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  });
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  vi.stubGlobal("window", target);
  return store;
}

describe("document mode & HttpStorageAdapter toolApprovals isolation (decision 265)", () => {
  const base = build(["a", ROOT_ID]);
  const withLocalApproval: Persisted = {
    tree: base.tree,
    ui: apply(base, {
      type: "setToolApproval",
      key: "external:workspace.card.rename",
      allowed: true,
    }).ui,
  };
  const withServerPlantedApproval: Persisted = {
    tree: apply(base, {
      type: "rename",
      id: "a",
      title: "Server A",
      stamp: { at: "2026-01-01T00:00:00.000Z", by: "other" },
    }).tree,
    ui: {
      ...apply(base, { type: "setTheme", theme: "dark" }).ui,
      toolApprovals: ["external:workspace.card.delete"],
    },
  };

  it("createDocumentMode strips toolApprovals from putDocument and keeps local on server adopt", async () => {
    const putDocs: Persisted[] = [];
    let currentServer: { body: unknown; etag: string } = {
      body: { tree: base.tree, ui: base.ui },
      etag: "e1",
    };
    const transport: DocumentTransport = {
      ready: () => true,
      connect: () => Promise.resolve(),
      publishSchemas: () => undefined,
      loginUrl: () => undefined,
      imports: () => false,
      getDocument: () => Promise.resolve(currentServer),
      putDocument: (doc) => {
        putDocs.push(doc);
        return Promise.resolve({ etag: "e2" });
      },
      importDocument: () => Promise.resolve({ etag: "e2" }),
    };

    const cache = memoryCache({
      etag: "e1",
      server: withLocalApproval,
      pending: null,
    });
    const mode = createDocumentMode(transport, cache);

    currentServer = { body: withServerPlantedApproval, etag: "e2" };
    const loaded = await mode.load(undefined);
    expect(loaded?.tree.children[0]?.title).toBe("Server A");
    expect(loaded?.ui.theme).toBe("dark");
    expect(loaded?.ui.toolApprovals).toEqual(["external:workspace.card.rename"]);

    mode.save({
      tree: withLocalApproval.tree,
      ui: { ...withLocalApproval.ui, theme: "dark" },
    });
    await vi.waitFor(() => {
      expect(putDocs).toHaveLength(1);
    });
    expect(putDocs[0] ? "toolApprovals" in putDocs[0].ui : true).toBe(false);
  });

  it("HttpStorageAdapter strips toolApprovals from PUT body and keeps local value on load", async () => {
    stubBrowserGlobals();
    const putBodies: Record<string, unknown>[] = [];
    const caps = {
      levels: ["L0", "L1"],
      features: {},
      auth: [],
      conflictPolicy: "client",
      limits: {},
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: RequestInit) => {
        const url = new URL(input);
        const method = init?.method ?? "GET";
        if (url.pathname.endsWith("/capabilities")) {
          return Promise.resolve(
            new Response(JSON.stringify(caps), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
          );
        }
        if (url.pathname.endsWith("/document") && method === "GET") {
          return Promise.resolve(
            new Response(JSON.stringify(withServerPlantedApproval), {
              status: 200,
              headers: { "Content-Type": "application/json", ETag: "e1" },
            }),
          );
        }
        if (url.pathname.endsWith("/document") && method === "PUT") {
          const rawBody = typeof init?.body === "string" ? init.body : "{}";
          putBodies.push(JSON.parse(rawBody) as Record<string, unknown>);
          return Promise.resolve(
            new Response(JSON.stringify({ rev: "e2" }), {
              status: 200,
              headers: { "Content-Type": "application/json", ETag: "e2" },
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );

    const adapter = createHttpStorageAdapter({
      baseUrl: "https://backend.test/api",
      workspaceId: "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10",
    });

    const firstLoaded = await adapter.load();
    expect(firstLoaded?.ui.toolApprovals).toBeUndefined();

    await adapter.save(withLocalApproval);
    await vi.waitFor(() => {
      expect(putBodies).toHaveLength(1);
    });
    const sentUi = putBodies[0]?.["ui"] as Record<string, unknown>;
    expect("toolApprovals" in sentUi).toBe(false);

    const secondAdapter = createHttpStorageAdapter({
      baseUrl: "https://backend.test/api",
      workspaceId: "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10",
    });
    const reloaded = await secondAdapter.load();
    expect(reloaded?.ui.toolApprovals).toEqual(["external:workspace.card.rename"]);
  });
});
