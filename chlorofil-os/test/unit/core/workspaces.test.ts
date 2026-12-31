/**
 * Multi-workspace core (spec 01-model §1, 05-shell §2.5, 06-persistence-sync §9.3, decisions
 * 105–108): the root reducer and its device prefs, the active projection, call-bound dispatch,
 * state and audit, unloading (`maxLoaded`, the busy rule), the delete's next workspace and the
 * directory tools, the `#/w/` hash routes, a share link of another workspace, and the backend
 * directory.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AuditLog, createAuditLog } from "@/core/audit";
import { createHttpClient } from "@/core/browser/httpClient";
import {
  createBackendWorkspaceDirectory,
  createLocalWorkspaceDirectory,
} from "@/core/browser/workspaces";
import { createSharing } from "@/core/browser/shareClient";
import { createCommandRegistry } from "@/core/commands";
import type { CommandRegistry } from "@/core/commandTypes";
import { hashFor, parseCardHash, routeOf } from "@/core/hashRoute";
import { ROOT_ID, type WorkspaceId, type WorkspaceState } from "@/core/model";
import { createStore } from "@/core/store";
import { registerDirectoryTools, type WorkspaceLifecycle } from "@/core/tools/directoryTools";
import {
  createActiveProjection,
  createCallBinding,
  createSliceStore,
  isDeviceAction,
  LOCAL_TENANT,
  LOCAL_USER,
  nextAfterRemove,
  slicesToUnload,
  type WorkspaceDirectory,
  type WorkspaceEntry,
  workspacesReducer,
  withDevice,
  type WorkspacesState,
  type WorkspacesStore,
} from "@/core/workspaces";
import { build, card, memoryStorage, registerTestTypes, STAMP, registerTools } from "./fixtures";

registerTestTypes();

const T0 = "2026-10-12T08:00:00.000Z";
const T1 = "2026-10-12T09:00:00.000Z";
const T2 = "2026-10-12T10:00:00.000Z";

const entry = (id: WorkspaceId, openedAt = T0): WorkspaceEntry => ({
  id,
  tenantId: "local",
  title: `Title ${id}`,
  createdAt: T0,
  openedAt,
});

/** Workspaces A (card a1) and B (card b1), both loaded, A active, the device prefs on. */
function twoWorkspaces(): WorkspacesState {
  return {
    me: LOCAL_USER,
    tenants: [LOCAL_TENANT],
    activeTenant: "local",
    active: "A",
    spaces: {
      A: { status: "loaded", state: build(["a1", ROOT_ID]) },
      B: { status: "loaded", state: build(["b1", ROOT_ID]) },
    },
    directory: [entry("A"), entry("B")],
    device: {},
  };
}

const slice = (state: WorkspacesState, id: WorkspaceId): WorkspaceState => {
  const slot = state.spaces[id];
  if (slot?.status !== "loaded") throw new Error(`${id} not loaded`);
  return slot.state;
};

describe("workspacesReducer", () => {
  it("routes an action to the active slice, or to its workspaceId", () => {
    const state = twoWorkspaces();
    const renamed = workspacesReducer(state, {
      type: "rename",
      id: "a1",
      title: "In A",
      stamp: STAMP,
    });
    expect(card(slice(renamed, "A"), "a1").title).toBe("In A");
    expect(renamed.spaces["B"]).toBe(state.spaces["B"]);
    const inB = workspacesReducer(state, {
      type: "rename",
      id: "b1",
      title: "In B",
      workspaceId: "B",
      stamp: STAMP,
    });
    expect(card(slice(inB, "B"), "b1").title).toBe("In B");
    expect(inB.spaces["A"]).toBe(state.spaces["A"]);
  });

  it("ignores an action for a slot that is not loaded", () => {
    const state = {
      ...twoWorkspaces(),
      spaces: { ...twoWorkspaces().spaces, C: { status: "loading" as const } },
    };
    expect(
      workspacesReducer(state, {
        type: "rename",
        id: ROOT_ID,
        title: "x",
        workspaceId: "C",
        stamp: STAMP,
      }),
    ).toBe(state);
  });

  it("activates only a loaded slot and stamps its openedAt", () => {
    const state = workspacesReducer(twoWorkspaces(), {
      type: "workspaceLoading",
      workspaceId: "C",
    });
    expect(workspacesReducer(state, { type: "activate", workspaceId: "C", at: T1 })).toBe(state);
    const next = workspacesReducer(state, { type: "activate", workspaceId: "B", at: T1 });
    expect(next.active).toBe("B");
    expect(next.directory.find((e) => e.id === "B")?.openedAt).toBe(T1);
  });

  it("keeps device prefs out of the slices with the directory on (decision 106)", () => {
    const state = twoWorkspaces();
    const next = workspacesReducer(state, { type: "setTheme", theme: "light" });
    expect(next.device).toEqual({ theme: "light" });
    expect(next.spaces).toBe(state.spaces);
    const layout = workspacesReducer(next, { type: "setShellLayout", layout: "classic" });
    expect(layout.device).toEqual({ theme: "light", shellLayout: "classic" });
    expect(workspacesReducer(layout, { type: "setTheme", theme: "light" })).toBe(layout);
    const approve = {
      type: "setToolApproval",
      key: "external:workspace.card.rename",
      allowed: true,
    } as const;
    expect(isDeviceAction(approve)).toBe(true);
    const approved = workspacesReducer(layout, approve);
    expect(approved.device.toolApprovals).toEqual(["external:workspace.card.rename"]);
    expect(approved.spaces).toBe(state.spaces);
    const sliceWithApproval = {
      ...slice(state, "A"),
      ui: { ...slice(state, "A").ui, toolApprovals: ["external:workspace.card.delete"] },
    };
    expect(withDevice(sliceWithApproval, approved.device).ui.toolApprovals).toEqual([
      "external:workspace.card.rename",
    ]);
    expect(withDevice(sliceWithApproval, {}).ui.toolApprovals).toBeUndefined();
  });

  it("sets the entry's title from a root rename and a loaded slice", () => {
    const renamed = workspacesReducer(twoWorkspaces(), {
      type: "rename",
      id: ROOT_ID,
      title: "Renamed",
      workspaceId: "B",
      stamp: STAMP,
    });
    expect(renamed.directory.find((e) => e.id === "B")?.title).toBe("Renamed");
    const loaded = workspacesReducer(renamed, {
      type: "workspaceLoaded",
      workspaceId: "A",
      state: build(),
    });
    expect(loaded.directory.find((e) => e.id === "A")?.title).toBe(build().tree.title);
  });

  it("marks a workspace pending from its sync status and keeps the marker on a re-list", () => {
    const pending = workspacesReducer(twoWorkspaces(), {
      type: "setSyncStatus",
      status: { state: "syncing", pending: 2, conflicts: [] },
      workspaceId: "B",
    });
    expect(pending.directory.find((e) => e.id === "B")?.pending).toBe(true);
    const relisted = workspacesReducer(pending, {
      type: "directorySet",
      directory: [entry("A"), entry("B"), entry("C")],
    });
    expect(relisted.directory.map((e) => e.pending === true)).toEqual([false, true, false]);
    const synced = workspacesReducer(relisted, {
      type: "setSyncStatus",
      status: { state: "saved", pending: 0, conflicts: [] },
      workspaceId: "B",
    });
    expect(synced.directory.find((e) => e.id === "B")?.pending).toBeUndefined();
  });

  it("never unloads the active slot", () => {
    const state = twoWorkspaces();
    expect(workspacesReducer(state, { type: "workspaceUnloaded", workspaceId: "A" })).toBe(state);
    const next = workspacesReducer(state, { type: "workspaceUnloaded", workspaceId: "B" });
    expect(next.spaces["B"]).toBeUndefined();
  });
});

describe("the active projection and slice stores", () => {
  it("folds the device prefs into ui, memoised on ui and device identity", () => {
    const root = createStore(workspacesReducer, {
      ...twoWorkspaces(),
      device: { theme: "light", panelVisible: true },
    });
    const store = createActiveProjection(root);
    const first = store.getState();
    expect(first.ui.theme).toBe("light");
    expect(first.ui.panelVisible).toBe(true);
    expect(store.getState()).toBe(first);
    expect(store.getState().ui).toBe(first.ui);
  });

  it("notifies only when the active projection changes", () => {
    const root = createStore(workspacesReducer, twoWorkspaces());
    const store = createActiveProjection(root);
    const seen: WorkspaceState[] = [];
    store.subscribe((state) => seen.push(state));
    root.dispatch({
      type: "rename",
      id: "b1",
      title: "background",
      workspaceId: "B",
      stamp: STAMP,
    });
    expect(seen).toHaveLength(0);
    root.dispatch({ type: "activate", workspaceId: "B", at: T1 });
    expect(seen).toHaveLength(1);
    expect(seen.map((state) => card(state, "b1").title)).toEqual(["background"]);
  });

  it("gives a raw slice store without the device prefs and tags its dispatches", () => {
    const root = createStore(workspacesReducer, { ...twoWorkspaces(), device: { theme: "light" } });
    const raw = createSliceStore(root, "B", { raw: true });
    expect(raw.getState().ui.theme).toBe("dark");
    raw.dispatch({ type: "rename", id: "b1", title: "x", stamp: STAMP });
    expect(card(slice(root.getState(), "B"), "b1").title).toBe("x");
    expect(card(slice(root.getState(), "A"), "a1").title).not.toBe("x");
  });
});

/** A root store, its projection, a registry bound per call and one audit log per workspace. */
function boundRegistry(): {
  root: WorkspacesStore;
  registry: CommandRegistry;
  audits: Map<WorkspaceId, AuditLog>;
} {
  const root = createStore(workspacesReducer, twoWorkspaces());
  const audits = new Map<WorkspaceId, AuditLog>([
    ["A", createAuditLog()],
    ["B", createAuditLog()],
  ]);
  const activeLog = () => audits.get(root.getState().active) ?? createAuditLog();
  const audit: AuditLog = {
    getEntries: () => activeLog().getEntries(),
    subscribe: (listener) => activeLog().subscribe(listener),
    record: (e) => activeLog().record(e),
    markUndone: (id, by) => activeLog().markUndone(id, by),
    markRedone: (undoId, by) => activeLog().markRedone(undoId, by),
    clear: () => activeLog().clear(),
  };
  const registry = createCommandRegistry(createActiveProjection(root), {
    audit,
    workspaces: createCallBinding(root, (id) => audits.get(id)),
  });
  registerTools(registry, audit);
  return { root, registry, audits };
}

describe("call-bound dispatch, state and audit (decision 105)", () => {
  it("records each call's audit entry in its own workspace's log", async () => {
    const { root, registry, audits } = boundRegistry();
    await registry.callTool("workspace.card.rename", { cardId: "a1", title: "A one" }, "ui");
    root.dispatch({ type: "activate", workspaceId: "B", at: T1 });
    await registry.callTool("workspace.card.rename", { cardId: "b1", title: "B one" }, "ui");
    expect(
      audits
        .get("A")
        ?.getEntries()
        .map((e) => e.tool),
    ).toEqual(["workspace.card.rename"]);
    expect(
      audits
        .get("B")
        ?.getEntries()
        .map((e) => e.tool),
    ).toEqual(["workspace.card.rename"]);
  });

  it("applies a confirmation confirmed after a switch to the workspace it began in", async () => {
    const { root, registry, audits } = boundRegistry();
    registry.setConfirmHandler(() => {
      root.dispatch({ type: "activate", workspaceId: "B", at: T1 });
      return Promise.resolve(true);
    });
    const result = await registry.callTool(
      "workspace.card.rename",
      { cardId: "a1", title: "Confirmed in A" },
      "external",
    );
    expect(result.isError).toBeFalsy();
    expect(root.getState().active).toBe("B");
    expect(card(slice(root.getState(), "A"), "a1").title).toBe("Confirmed in A");
    expect(card(slice(root.getState(), "B"), "b1").title).not.toBe("Confirmed in A");
    expect(audits.get("A")?.getEntries()).toHaveLength(1);
    expect(audits.get("B")?.getEntries()).toHaveLength(0);
  });

  it("gives the handler the bound workspace's state", async () => {
    const { root, registry } = boundRegistry();
    let seen = "";
    registry.register({
      name: "test.peek",
      title: "Peek",
      description: "Reads the bound state after a switch.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false },
      exposedTo: ["ui"],
      handler: async (_args, env) => {
        root.dispatch({ type: "activate", workspaceId: "B", at: T1 });
        await Promise.resolve();
        seen = env.state.tree.children.map((c) => c.id).join();
        env.dispatch({ type: "rename", id: ROOT_ID, title: "still A", stamp: STAMP });
        return null;
      },
    });
    await registry.callTool("test.peek", {}, "ui");
    expect(seen).toBe("a1");
    expect(slice(root.getState(), "A").tree.title).toBe("still A");
    expect(slice(root.getState(), "B").tree.title).not.toBe("still A");
  });

  it("refuses a confirmed call whose workspace was unloaded meanwhile", async () => {
    const { root, registry } = boundRegistry();
    registry.setConfirmHandler(() => {
      root.dispatch({ type: "activate", workspaceId: "B", at: T1 });
      root.dispatch({ type: "workspaceUnloaded", workspaceId: "A" });
      return Promise.resolve(true);
    });
    const result = await registry.callTool(
      "workspace.card.rename",
      { cardId: "a1", title: "gone" },
      "external",
    );
    expect(result.isError).toBe(true);
  });

  it("never lets Undo in B touch A", async () => {
    const { root, registry } = boundRegistry();
    await registry.callTool("workspace.card.rename", { cardId: "a1", title: "A edit" }, "ui");
    root.dispatch({ type: "activate", workspaceId: "B", at: T1 });
    const undo = await registry.callTool("workspace.undo", {}, "ui");
    expect(undo.isError).toBe(true);
    expect(card(slice(root.getState(), "A"), "a1").title).toBe("A edit");
    root.dispatch({ type: "activate", workspaceId: "A", at: T2 });
    await registry.callTool("workspace.undo", {}, "ui");
    expect(card(slice(root.getState(), "A"), "a1").title).not.toBe("A edit");
  });
});

describe("unloading (decision 105)", () => {
  it("unloads the least recently active beyond maxLoaded", () => {
    expect(slicesToUnload(["A", "B", "C"], 2, new Set(["C"]), () => false)).toEqual(["A"]);
    expect(slicesToUnload(["A", "B", "C", "D"], 2, new Set(["D"]), () => false)).toEqual([
      "A",
      "B",
    ]);
    expect(slicesToUnload(["A", "B"], 2, new Set(["B"]), () => false)).toEqual([]);
  });

  it("never unloads a busy slice, nor the active one or the one being activated", () => {
    const busy = (id: WorkspaceId) => id === "A";
    expect(slicesToUnload(["A", "B", "C"], 2, new Set(["C"]), busy)).toEqual(["B"]);
    expect(slicesToUnload(["A", "B", "C"], 1, new Set(["B", "C"]), busy)).toEqual([]);
  });
});

describe("delete (decision 108)", () => {
  it("opens the most recently opened other workspace", () => {
    const directory = [entry("A", T2), entry("B", T0), entry("C", T1)];
    expect(nextAfterRemove(directory, "A")).toBe("C");
    expect(nextAfterRemove(directory, "C")).toBe("A");
    expect(nextAfterRemove([entry("A")], "A")).toBeUndefined();
  });
});

/** A directory of `ids` in memory; `removed` and `renamed` record the calls. */
function memoryDirectory(ids: WorkspaceId[]) {
  let entries = ids.map((id) => entry(id));
  const removed: WorkspaceId[] = [];
  const directory: WorkspaceDirectory = {
    list: () => Promise.resolve(entries),
    create: ({ title } = {}) => {
      const made = { ...entry(`W${String(entries.length + 1)}`), title: title ?? "Workspace" };
      entries = [...entries, made];
      return Promise.resolve(made);
    },
    rename: (id, title) => {
      entries = entries.map((e) => (e.id === id ? { ...e, title } : e));
      return Promise.resolve();
    },
    remove: (id) => {
      removed.push(id);
      entries = entries.filter((e) => e.id !== id);
      return Promise.resolve();
    },
    adapterFor: () => ({
      workspace: { load: () => Promise.resolve(null), save: () => Promise.resolve() },
      audit: { load: () => [], save: () => undefined, clear: () => undefined },
    }),
    lastActive: () => undefined,
    setLastActive: () => undefined,
  };
  return { directory, removed };
}

describe("directory tools (decision 108)", () => {
  /** The tools over a lifecycle that switches and deletes in the root store directly. */
  function tools(ids: WorkspaceId[]) {
    const { registry, root } = boundRegistry();
    const { directory, removed } = memoryDirectory(ids);
    const listed = async () => {
      root.dispatch({ type: "directorySet", directory: await directory.list() });
      return root.getState().directory;
    };
    const lifecycle: WorkspaceLifecycle = {
      root,
      directory,
      listed,
      open: (id) => {
        root.dispatch({ type: "activate", workspaceId: id, at: T2 });
        return Promise.resolve(true);
      },
      rename: (id, title) => directory.rename(id, title),
      remove: async (id) => {
        await directory.remove(id);
        root.dispatch({ type: "workspaceRemoved", workspaceId: id });
        return true;
      },
    };
    root.dispatch({ type: "directorySet", directory: ids.map((id) => entry(id)) });
    registerDirectoryTools(registry, lifecycle);
    return { registry, root, removed };
  }

  it("refuses to delete the last workspace and an unknown one", async () => {
    const { registry } = tools(["A"]);
    const last = await registry.callTool("workspace.directory.delete", { workspaceId: "A" }, "ui");
    expect(last.isError).toBe(true);
    expect(JSON.stringify(last)).toContain("lastWorkspace");
    const { registry: two } = tools(["A", "B"]);
    const unknown = await two.callTool("workspace.directory.open", { workspaceId: "Z" }, "ui");
    expect(JSON.stringify(unknown)).toContain("Workspace not found");
  });

  it("lists, opens and deletes through the lifecycle", async () => {
    const { registry, root, removed } = tools(["A", "B"]);
    const list = await registry.callTool("workspace.directory.list", {}, "ui");
    expect(JSON.stringify(list.structuredContent)).toContain('"active":true');
    await registry.callTool("workspace.directory.open", { workspaceId: "B" }, "ui");
    expect(root.getState().active).toBe("B");
    await registry.callTool("workspace.directory.delete", { workspaceId: "A" }, "ui");
    expect(removed).toEqual(["A"]);
    expect(root.getState().directory.map((e) => e.id)).toEqual(["B"]);
  });

  it("lists the directory to the assistant but keeps open and delete away from it", () => {
    const { registry } = tools(["A", "B"]);
    const names = registry.listTools("assistant").map((t) => t.name);
    expect(names).toContain("workspace.directory.list");
    expect(names).not.toContain("workspace.directory.open");
    expect(names).not.toContain("workspace.directory.delete");
  });
});

describe("hash routes (decision 107)", () => {
  const known = (id: WorkspaceId) => id === "A" || id === "B";

  it("writes and parses the #/w/ forms", () => {
    expect(hashFor(ROOT_ID, "A")).toBe("#/w/A");
    expect(hashFor("c1", "A")).toBe("#/w/A/c/c1");
    expect(hashFor("c1")).toBe("#/c/c1");
    expect(parseCardHash("#/w/A/c/c1")).toEqual({ workspaceId: "A", cardId: "c1" });
    expect(parseCardHash("#/w/A")).toEqual({ workspaceId: "A", cardId: ROOT_ID });
    expect(parseCardHash("#/w/A/c/")).toBeUndefined();
    expect(parseCardHash("#/w//c/x")).toBeUndefined();
  });

  it("rewrites #/ and #/c/<id> to the active workspace", () => {
    expect(routeOf("#/c/c1", { active: "A", known })).toEqual({
      kind: "here",
      cardId: "c1",
      hash: "#/w/A/c/c1",
    });
    expect(routeOf("#/", { active: "A", known })).toEqual({
      kind: "here",
      cardId: ROOT_ID,
      hash: "#/w/A",
    });
  });

  it("opens another listed workspace, and says an unknown one is not found", () => {
    expect(routeOf("#/w/B/c/b1", { active: "A", known })).toEqual({
      kind: "open",
      workspaceId: "B",
      cardId: "b1",
    });
    expect(routeOf("#/w/Z/c/b1", { active: "A", known })).toEqual({ kind: "unknownWorkspace" });
  });

  it("with one workspace keeps the #/c/ form and takes a #/w/ hash as invalid", () => {
    expect(routeOf("#/c/c1")).toEqual({ kind: "here", cardId: "c1", hash: "#/c/c1" });
    expect(routeOf("#/w/A/c/c1")).toEqual({ kind: "invalid" });
  });
});

describe("a share link of another workspace (spec 06-persistence-sync §9.3, decision 108)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the other workspace instead of resolving to a card here", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              input.endsWith("/links/other")
                ? { workspaceId: "B", cardId: "b1", role: "viewer" }
                : { workspaceId: "A", cardId: "a1", role: "viewer" },
            ),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        ),
      ),
    );
    const resync = vi.fn(() => Promise.resolve());
    const { share } = createSharing(
      createHttpClient({ baseUrl: "https://backend.test", workspaceId: "A" }),
      resync,
    );
    expect(await share.redeem("other")).toEqual({ workspaceId: "B", cardId: "b1" });
    expect(resync).not.toHaveBeenCalled();
    expect(await share.redeem("here")).toEqual({ cardId: "a1" });
    expect(resync).toHaveBeenCalledTimes(1);
  });
});

describe("the backend directory (decision 107)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /**
   * Stubs `localStorage` (in memory) and `fetch`: capabilities at `levels`, two pages of
   * workspaces; records the requests.
   */
  function backend(levels: string[]) {
    const seen: string[] = [];
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: RequestInit) => {
        const url = new URL(input);
        seen.push(`${init?.method ?? "GET"} ${url.pathname}${url.search}`);
        const body =
          url.pathname === "/capabilities"
            ? {
                levels,
                features: {},
                auth: [{ type: "none" }],
                conflictPolicy: "client",
                limits: {},
              }
            : url.search.includes("cursor=2")
              ? { items: [{ id: "B", title: "Beta", createdAt: T1 }], next: null }
              : init?.method === "DELETE"
                ? null
                : { items: [{ id: "A", title: "Alpha", createdAt: T0 }], next: "2" };
        return Promise.resolve(
          body === null
            ? new Response(null, { status: 204 })
            : new Response(JSON.stringify(body), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              }),
        );
      }),
    );
    return seen;
  }

  it("lists every page at L1 and deletes with DELETE /workspaces/{ws}", async () => {
    const seen = backend(["L0", "L1"]);
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
    });
    const list = await directory.list();
    expect(list.map((e) => [e.id, e.title, e.openedAt])).toEqual([
      ["A", "Alpha", T0],
      ["B", "Beta", T1],
    ]);
    await directory.remove("B");
    expect(seen).toContain("DELETE /workspaces/B");
    expect(directory.manages?.()).toBe(true);
  });

  /** An L1 backend with no workspaces; `taken` answers 409 to a POST of that id. */
  function emptyBackend(taken?: string) {
    const posted: string[] = [];
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: RequestInit) => {
        const url = new URL(input);
        const json = (body: unknown, status = 200) =>
          Promise.resolve(
            new Response(JSON.stringify(body), {
              status,
              headers: { "Content-Type": "application/json" },
            }),
          );
        if (url.pathname === "/capabilities")
          return json({
            levels: ["L0", "L1"],
            features: {},
            auth: [{ type: "none" }],
            conflictPolicy: "client",
            limits: {},
          });
        if (init?.method !== "POST") return json({ items: [], next: null });
        const { id, title } = JSON.parse(init.body as string) as { id: string; title: string };
        posted.push(id);
        if (id === taken)
          return json({ type: "urn:chlorofil:problem:id-conflict", status: 409 }, 409);
        return json({ id, title, createdAt: T0 }, 201);
      }),
    );
    return posted;
  }

  it("creates the first workspace under the configured id (decision 329)", async () => {
    const posted = emptyBackend();
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
    });
    expect((await directory.create({ title: "First" })).id).toBe("A");
    expect(posted).toEqual(["A"]);
  });

  it("takes a new id when the configured one is taken", async () => {
    const posted = emptyBackend("A");
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
    });
    const created = await directory.create({ title: "First" });
    expect(posted[0]).toBe("A");
    expect(created.id).not.toBe("A");
    expect(posted).toEqual(["A", created.id]);
  });

  it("gives a workspace created beside others a new id", async () => {
    const seen = backend(["L0", "L1"]);
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
    });
    await directory.create({ title: "Next" }).catch(() => undefined);
    expect(seen.filter((s) => s.startsWith("POST"))).toHaveLength(1);
    const post = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === "POST");
    expect((JSON.parse(post?.[1]?.body as string) as { id: string }).id).not.toBe("A");
  });

  it("opens the configured workspace first on a device with no last active one", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
    });
    expect(directory.lastActive()).toBe("A");
    directory.setLastActive("B", T1);
    expect(directory.lastActive()).toBe("B");
    expect(localStorage.getItem("chlorofil:tenant:local:workspaces:active")).toBe("B");
  });

  it("keeps the configured workspace at L0 and says so once", async () => {
    backend(["L0"]);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
    });
    expect((await directory.list()).map((e) => e.id)).toEqual(["A"]);
    expect((await directory.list()).map((e) => e.id)).toEqual(["A"]);
    expect(info).toHaveBeenCalledTimes(1);
    expect(directory.manages?.()).toBe(false);
    await expect(directory.create({ title: "x" })).rejects.toThrow();
  });

  it("lists the configured workspace while the backend cannot be reached, and asks again", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
    });
    expect((await directory.list()).map((e) => e.id)).toEqual(["A"]);
    expect(directory.manages?.()).toBe(true);
    backend(["L0", "L1"]);
    expect((await directory.list()).map((e) => e.id)).toEqual(["A", "B"]);
  });

  it("offline lists this device's last active workspace, else the configured one, else rejects", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const config = { baseUrl: "https://b.test", workspaceId: "" };
    const fresh = createBackendWorkspaceDirectory(config);
    await expect(fresh.list()).rejects.toThrow("cannot be reached");
    expect(fresh.lastActive()).toBeUndefined();
    const configured = createBackendWorkspaceDirectory({ ...config, workspaceId: "A" });
    expect((await configured.list()).map((e) => e.id)).toEqual(["A"]);
    localStorage.setItem("chlorofil:tenant:active", JSON.stringify("globex"));
    localStorage.setItem("chlorofil:tenant:globex:workspaces:active", "G1");
    const returning = createBackendWorkspaceDirectory(config);
    await returning.principal?.();
    expect((await returning.list()).map((e) => [e.id, e.tenantId])).toEqual([["G1", "local"]]);
    expect(returning.tenant?.()).toBe("local");
  });

  it("after an offline start reads /me once the backend answers and lists the tenant chosen last", async () => {
    let online: (() => void) | undefined;
    vi.stubGlobal("window", {
      addEventListener: (type: string, listener: () => void) => {
        if (type === "online") online = listener;
      },
      removeEventListener: (type: string, listener: () => void) => {
        if (type === "online" && online === listener) online = undefined;
      },
    });
    vi.stubGlobal("localStorage", memoryStorage());
    localStorage.setItem("chlorofil:tenant:active", JSON.stringify("globex"));
    localStorage.setItem("chlorofil:tenant:globex:workspaces:active", "G1");
    let up = false;
    const seen: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: RequestInit) => {
        if (!up) return Promise.reject(new TypeError("Failed to fetch"));
        const url = new URL(input);
        seen.push(`${init?.method ?? "GET"} ${url.pathname}${url.search}`);
        const tenants = [
          { id: "acme", name: "Acme", role: "member" },
          { id: "globex", name: "Globex", role: "admin" },
        ];
        const body =
          url.pathname === "/capabilities"
            ? {
                levels: ["L0", "L1"],
                features: {},
                auth: [{ type: "cookie" }],
                conflictPolicy: "client",
                limits: {},
              }
            : url.pathname === "/me"
              ? { id: "u1", name: "Ada", tenants }
              : { items: [{ id: "G1", tenantId: "globex", title: "One", createdAt: T0 }] };
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }),
    );
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "",
      credentials: "include",
    });
    await directory.principal?.();
    expect((await directory.list()).map((e) => e.id)).toEqual(["G1"]);
    const principals: string[][] = [];
    const lists: string[][] = [];
    const offPrincipal = directory.subscribePrincipal?.((read) => {
      principals.push(read.tenants.map((t) => t.id));
    });
    const offList = directory.subscribe?.((entries) => {
      lists.push(entries.map((e) => `${e.tenantId}/${e.id}`));
    });
    try {
      expect(online).toBeDefined();
      up = true;
      online?.();
      await vi.waitFor(() => {
        expect(lists).toEqual([["globex/G1"]]);
      });
      expect(principals).toEqual([["acme", "globex"]]);
      expect(directory.tenant?.()).toBe("globex");
      expect(seen).toContain("GET /workspaces?tenant=globex");
      expect(online).toBeUndefined();
    } finally {
      offPrincipal?.();
      offList?.();
    }
  });
  it("an offline start opens the last active workspace of the tenant the first /me picked", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    let up = true;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        if (!up) return Promise.reject(new TypeError("Failed to fetch"));
        const url = new URL(input);
        const body =
          url.pathname === "/capabilities"
            ? {
                levels: ["L0", "L1"],
                features: {},
                auth: [{ type: "cookie" }],
                conflictPolicy: "client",
                limits: {},
              }
            : url.pathname === "/me"
              ? { id: "u1", name: "Ada", tenants: [{ id: "acme", name: "Acme", role: "member" }] }
              : { items: [{ id: "A1", tenantId: "acme", title: "One", createdAt: T0 }] };
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }),
    );
    const config = {
      baseUrl: "https://b.test",
      workspaceId: "configured",
      credentials: "include" as const,
    };
    const online = createBackendWorkspaceDirectory(config);
    await online.principal?.();
    expect((await online.list()).map((e) => e.id)).toEqual(["A1"]);
    online.setLastActive("A1", T1);
    up = false;
    const offline = createBackendWorkspaceDirectory(config);
    await offline.principal?.();
    expect((await offline.list()).map((e) => e.id)).toEqual(["A1"]);
  });
});

describe("tenants (decisions 248, 249, 252)", () => {
  const other = { id: "t2", name: "Other", role: "member" as const };

  it("principalSet sets the user and its tenants", () => {
    const state = twoWorkspaces();
    const me = { id: "u1", name: "Ada" };
    const next = workspacesReducer(state, {
      type: "principalSet",
      me,
      tenants: [LOCAL_TENANT, other],
    });
    expect(next.me).toBe(me);
    expect(next.tenants.map((t) => t.id)).toEqual(["local", "t2"]);
    expect(workspacesReducer(next, { type: "principalSet", me, tenants: next.tenants })).toBe(next);
  });

  it("tenantActivate: the tenant's directory, its loaded workspace active, every other slot dropped", () => {
    const state = workspacesReducer(twoWorkspaces(), {
      type: "workspaceLoaded",
      workspaceId: "C",
      state: build(["c1", ROOT_ID]),
    });
    const directory = [{ ...entry("C"), tenantId: "t2" }];
    const next = workspacesReducer(state, {
      type: "tenantActivate",
      tenantId: "t2",
      directory,
      workspaceId: "C",
      at: T2,
    });
    expect(next.activeTenant).toBe("t2");
    expect(next.active).toBe("C");
    expect(Object.keys(next.spaces)).toEqual(["C"]);
    expect(next.directory.map((e) => [e.id, e.openedAt])).toEqual([["C", T2]]);
    const unloaded = workspacesReducer(twoWorkspaces(), {
      type: "tenantActivate",
      tenantId: "t2",
      directory,
      workspaceId: "C",
      at: T2,
    });
    expect(unloaded.activeTenant).toBe("local");
  });

  it("tenantEmptied: the tenant active with no workspace, no slot and an empty directory (decision 319)", () => {
    const next = workspacesReducer(twoWorkspaces(), { type: "tenantEmptied", tenantId: "t2" });
    expect(next.activeTenant).toBe("t2");
    expect(next.active).toBe("");
    expect(next.spaces).toEqual({});
    expect(next.directory).toEqual([]);
    expect(workspacesReducer(next, { type: "tenantEmptied", tenantId: "t2" })).toBe(next);
    const loaded = workspacesReducer(next, {
      type: "workspaceLoaded",
      workspaceId: "N",
      state: build(["n1", ROOT_ID]),
    });
    const opened = workspacesReducer(
      workspacesReducer(loaded, { type: "directorySet", directory: [entry("N")] }),
      { type: "activate", workspaceId: "N", at: T2 },
    );
    expect(opened.active).toBe("N");
    expect(opened.activeTenant).toBe("t2");
  });

  it("membershipSet sets a root role, and null drops an inactive workspace (lost access)", () => {
    const state = twoWorkspaces();
    const viewer = workspacesReducer(state, {
      type: "membershipSet",
      workspaceId: "B",
      role: "viewer",
    });
    expect(viewer.directory.find((e) => e.id === "B")?.role).toBe("viewer");
    expect(
      workspacesReducer(viewer, { type: "membershipSet", workspaceId: "B", role: "viewer" }),
    ).toBe(viewer);
    const lost = workspacesReducer(viewer, { type: "membershipSet", workspaceId: "B", role: null });
    expect(lost.directory.map((e) => e.id)).toEqual(["A"]);
    expect("B" in lost.spaces).toBe(false);
    expect(workspacesReducer(lost, { type: "membershipSet", workspaceId: "A", role: null })).toBe(
      lost,
    );
    expect(workspacesReducer(lost, { type: "membershipSet", workspaceId: "Z", role: null })).toBe(
      lost,
    );
  });

  it("the local directory keeps tenant local's listing on its own keys (decision 250)", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    localStorage.setItem("chlorofil:workspaces", JSON.stringify([entry("OLD")]));
    const directory = createLocalWorkspaceDirectory();
    expect(directory.tenant?.()).toBe("local");
    expect(await directory.list()).toEqual([]);
    const created = await directory.create({ title: "One", rootType: "note" });
    expect(created).toMatchObject({ tenantId: "local", title: "One", rootType: "note" });
    const stored: unknown = JSON.parse(
      localStorage.getItem("chlorofil:tenant:local:workspaces") ?? "[]",
    );
    expect(stored).toEqual([
      {
        id: created.id,
        title: "One",
        createdAt: created.createdAt,
        openedAt: created.openedAt,
        rootType: "note",
      },
    ]);
    expect(localStorage.getItem("chlorofil:tenant:active")).toBe(JSON.stringify("local"));
    directory.setLastActive(created.id, T1);
    expect(localStorage.getItem("chlorofil:tenant:local:workspaces:active")).toBe(created.id);
    expect((await directory.list()).map((e) => [e.id, e.tenantId, e.openedAt])).toEqual([
      [created.id, "local", T1],
    ]);
  });
});
