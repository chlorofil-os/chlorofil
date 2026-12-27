/**
 * The boot attaches the save loop and the mount's `ready` waits for the root's role (decision 267,
 * spec 09-architecture §5.1); the multi-workspace boot seeds the workspace it created itself, also
 * when the directory made it with an empty root, and no other (spec 06-persistence-sync §2.2,
 * decision 108).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersistedState, StorageAdapter } from "@/core/browser/storage";
import { selectRootRoleKnown } from "@/core/access";
import { ROOT_ID, SAVED_STATUS, type SyncStatus, type WorkspaceState } from "@/core/model";
import { createFixedWorkspaceDirectory } from "@/core/browser/workspaces";
import { refusalOfResult } from "@/core/refusal";
import type { WorkspaceDirectory, WorkspaceEntry } from "@/core/workspaces";
import {
  type BootOptions,
  createBoot,
  NO_HISTORY,
  rootTypeProblem,
  whenReady,
} from "@/shell-common/boot";
import { build, card, memoryStorage, registerTestTypes } from "../core/fixtures";

registerTestTypes();

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The page the save loop and the device prefs listen to, as no-ops (Node has no DOM). */
function stubPage(): void {
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  vi.stubGlobal("window", target);
  vi.stubGlobal("localStorage", memoryStorage());
}

/** An adapter loading `start` (null: nothing stored) that records each save. */
function recording(start: WorkspaceState | null): StorageAdapter & { saved: PersistedState[] } {
  const saved: PersistedState[] = [];
  return {
    saved,
    load: () => Promise.resolve(start),
    save: (state) => {
      saved.push(state);
      return Promise.resolve();
    },
  };
}

const NO_AUDIT = { load: () => [], save: () => undefined, clear: () => undefined };

const seed: BootOptions["seed"] = async (registry) => {
  await registry.callTool(
    "workspace.card.create",
    { parentId: ROOT_ID, type: "note", title: "Seeded" },
    "ui",
  );
};

const titles = (state: { tree: { children: readonly { title: string }[] } }) =>
  state.tree.children.map((c) => c.title);

describe("a fixed directory: the boot owns the save loop (decision 267)", () => {
  it("a write made as soon as the boot resolves is saved without a later change", async () => {
    vi.useFakeTimers();
    stubPage();
    const adapter = recording(build(["a", ROOT_ID]));
    const boot = await createBoot(
      { directory: createFixedWorkspaceDirectory({ workspace: adapter, audit: NO_AUDIT }) },
      NO_HISTORY,
    )();
    try {
      expect(boot.persistence).toBeDefined();
      await boot.registry.callTool("workspace.card.rename", { cardId: "a", title: "Gap" }, "ui");
      await vi.advanceTimersByTimeAsync(3000);
      expect(adapter.saved.map((s) => card(s as WorkspaceState, "a").title)).toContain("Gap");
    } finally {
      boot.dispose();
    }
  });

  it("dispose flushes and stops the loop", async () => {
    vi.useFakeTimers();
    stubPage();
    const adapter = recording(build(["a", ROOT_ID]));
    const boot = await createBoot(
      { directory: createFixedWorkspaceDirectory({ workspace: adapter, audit: NO_AUDIT }) },
      NO_HISTORY,
    )();
    await boot.registry.callTool("workspace.card.rename", { cardId: "a", title: "Last" }, "ui");
    boot.dispose();
    expect(adapter.saved.map((s) => card(s as WorkspaceState, "a").title)).toEqual(["Last"]);
    await boot.registry.callTool("workspace.card.rename", { cardId: "a", title: "After" }, "ui");
    await vi.advanceTimersByTimeAsync(3000);
    expect(adapter.saved).toHaveLength(1);
  });
});

describe("ready: the root's role is known (decision 267)", () => {
  const withAccess = (roles: Record<string, "editor" | null>): SyncStatus => ({
    ...SAVED_STATUS,
    access: { roles },
  });

  it("selectRootRoleKnown: true without roles, else once the root's role was answered", () => {
    const s = build(["a", ROOT_ID]);
    expect(selectRootRoleKnown(s)).toBe(true);
    expect(selectRootRoleKnown({ ...s, sync: withAccess({}) })).toBe(false);
    expect(selectRootRoleKnown({ ...s, sync: withAccess({ a: "editor" }) })).toBe(false);
    expect(selectRootRoleKnown({ ...s, sync: withAccess({ [ROOT_ID]: "editor" }) })).toBe(true);
    expect(selectRootRoleKnown({ ...s, sync: withAccess({ [ROOT_ID]: null }) })).toBe(true);
  });

  it("whenReady resolves at once on a local workspace", async () => {
    stubPage();
    const adapter = recording(build(["a", ROOT_ID]));
    const boot = await createBoot(
      { directory: createFixedWorkspaceDirectory({ workspace: adapter, audit: NO_AUDIT }) },
      NO_HISTORY,
    )();
    try {
      await expect(whenReady(boot.store)).resolves.toBeUndefined();
    } finally {
      boot.dispose();
    }
  });

  it("whenReady waits for the adapter's status to carry the root's role", async () => {
    stubPage();
    let report: ((status: SyncStatus) => void) | undefined;
    const adapter: StorageAdapter = {
      ...recording(build(["a", ROOT_ID])),
      onStatus: (listener) => {
        report = listener;
        listener(withAccess({}));
        return () => undefined;
      },
    };
    const boot = await createBoot(
      { directory: createFixedWorkspaceDirectory({ workspace: adapter, audit: NO_AUDIT }) },
      NO_HISTORY,
    )();
    try {
      let ready = false;
      void whenReady(boot.store).then(() => {
        ready = true;
      });
      await Promise.resolve();
      expect(boot.store.getState().sync?.access).toEqual({ roles: {} });
      expect(ready).toBe(false);
      report?.(withAccess({ a: "editor" }));
      await Promise.resolve();
      expect(ready).toBe(false);
      report?.(withAccess({ [ROOT_ID]: "editor" }));
      await Promise.resolve();
      expect(ready).toBe(true);
    } finally {
      boot.dispose();
    }
  });
});

/** A directory over in-memory adapters; `create` stores an empty root, as `POST /workspaces`. */
function directoryOf(listed: readonly WorkspaceEntry[], stored: Record<string, WorkspaceState>) {
  const entries = [...listed];
  const adapters = new Map<string, ReturnType<typeof recording>>();
  const adapterOf = (id: string) => {
    let adapter = adapters.get(id);
    if (!adapter) {
      adapter = recording(stored[id] ?? null);
      adapters.set(id, adapter);
    }
    return adapter;
  };
  const directory: WorkspaceDirectory = {
    list: () => Promise.resolve([...entries]),
    create: (options) => {
      const id = `w${entries.length + 1}`;
      const at = new Date().toISOString();
      const entry = {
        id,
        tenantId: "local",
        title: options?.title ?? "Workspace",
        createdAt: at,
        openedAt: at,
      };
      entries.push(entry);
      stored[id] = build();
      return Promise.resolve(entry);
    },
    rename: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    adapterFor: (id) => ({ workspace: adapterOf(id), audit: NO_AUDIT }),
    lastActive: () => undefined,
    setLastActive: () => undefined,
  };
  return { directory, adapterOf };
}

describe("multi-workspace seed (spec 06-persistence-sync §2.2, decision 108)", () => {
  it("seeds the first workspace the boot created, though the directory stored an empty root", async () => {
    stubPage();
    const { directory, adapterOf } = directoryOf([], {});
    const boot = await createBoot({ directory, seed }, NO_HISTORY)();
    try {
      expect(titles(boot.store.getState())).toEqual(["Seeded"]);
      expect(adapterOf("w1").saved.map(titles)).toContainEqual(["Seeded"]);
    } finally {
      boot.dispose();
    }
  });

  it("does not seed a listed workspace whose root has no children", async () => {
    stubPage();
    const at = "2026-10-01T00:00:00.000Z";
    const { directory, adapterOf } = directoryOf(
      [{ id: "w1", tenantId: "local", title: "Kept", createdAt: at, openedAt: at }],
      {
        w1: build(),
      },
    );
    const boot = await createBoot({ directory, seed }, NO_HISTORY)();
    try {
      expect(titles(boot.store.getState())).toEqual([]);
      expect(adapterOf("w1").saved.flatMap(titles)).toEqual([]);
    } finally {
      boot.dispose();
    }
  });
});

describe("a fixed directory's only workspace (spec 06-persistence-sync §2.2, decision 250)", () => {
  it("is seeded when nothing valid is stored for it", async () => {
    stubPage();
    const adapter = recording(null);
    const directory = createFixedWorkspaceDirectory({ workspace: adapter, audit: NO_AUDIT });
    const boot = await createBoot({ directory, seed }, NO_HISTORY)();
    try {
      expect(titles(boot.store.getState())).toEqual(["Seeded"]);
      expect(adapter.saved.map(titles)).toContainEqual(["Seeded"]);
    } finally {
      boot.dispose();
    }
  });

  it("is not seeded when it is stored, and the root state names the local tenant and user", async () => {
    stubPage();
    const adapter = recording(build(["a", ROOT_ID]));
    const directory = createFixedWorkspaceDirectory({ workspace: adapter, audit: NO_AUDIT });
    const boot = await createBoot({ directory, seed }, NO_HISTORY)();
    try {
      expect(boot.store.getState().tree.children.map((c) => c.id)).toEqual(["a"]);
      const root = boot.workspaces.root.getState();
      expect(root.activeTenant).toBe("local");
      expect(root.tenants.map((t) => t.id)).toEqual(["local"]);
      expect(root.me.id).toBe("local");
      expect(root.directory.map((e) => e.tenantId)).toEqual(["local"]);
    } finally {
      boot.dispose();
    }
  });
});

describe("root type per workspace (decision 298)", () => {
  it("a fresh workspace gets its entry's rootType", async () => {
    stubPage();
    const at = "2026-10-01T00:00:00.000Z";
    const { directory } = directoryOf(
      [
        {
          id: "w1",
          tenantId: "local",
          title: "Notes",
          createdAt: at,
          openedAt: at,
          rootType: "note",
        },
      ],
      {},
    );
    const boot = await createBoot({ directory, rootTypes: ["container", "note"] }, NO_HISTORY)();
    try {
      expect(boot.store.getState().tree.type).toBe("note");
    } finally {
      boot.dispose();
    }
  });

  it("a stored root outside rootTypes is invalid stored data: a fresh root, one warning", async () => {
    stubPage();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const at = "2026-10-01T00:00:00.000Z";
    const { directory } = directoryOf(
      [{ id: "w1", tenantId: "local", title: "Old", createdAt: at, openedAt: at }],
      { w1: build(["a", ROOT_ID]) },
    );
    const boot = await createBoot(
      { directory, rootType: "note", rootTypes: ["note"] },
      NO_HISTORY,
    )();
    try {
      expect(boot.store.getState().tree.type).toBe("note");
      expect(titles(boot.store.getState())).toEqual([]);
      expect(
        warn.mock.calls.filter(([m]) => String(m).includes("root type container, not note")),
      ).toHaveLength(1);
    } finally {
      boot.dispose();
      warn.mockRestore();
    }
  });

  it("workspace.directory.create takes one of rootTypes, by default the mount's rootType", async () => {
    stubPage();
    const { directory } = directoryOf([], {});
    const create = vi.spyOn(directory, "create");
    const boot = await createBoot(
      { directory, rootType: "note", rootTypes: ["container", "note"] },
      NO_HISTORY,
    )();
    try {
      expect(create).toHaveBeenLastCalledWith({ rootType: "note" });
      const call = (args: Record<string, unknown>) =>
        boot.registry.callTool("workspace.directory.create", { open: false, ...args }, "ui");
      expect((await call({ title: "Board", rootType: "container" })).isError).toBeFalsy();
      expect(create).toHaveBeenLastCalledWith({ title: "Board", rootType: "container" });
      expect((await call({ title: "Plain" })).isError).toBeFalsy();
      expect(create).toHaveBeenLastCalledWith({ title: "Plain", rootType: "note" });
      const calls = create.mock.calls.length;
      expect(refusalOfResult(await call({ rootType: "query" }))).toMatchObject({
        code: "invalidArguments",
        reason: "Root type query is not one of container, note",
      });
      expect(create.mock.calls).toHaveLength(calls);
    } finally {
      boot.dispose();
    }
  });

  it("Import as new creates the workspace with the imported root's type", async () => {
    stubPage();
    const at = "2026-10-01T00:00:00.000Z";
    const { directory } = directoryOf(
      [
        {
          id: "w1",
          tenantId: "local",
          title: "Notes",
          createdAt: at,
          openedAt: at,
          rootType: "note",
        },
      ],
      {},
    );
    const create = vi.spyOn(directory, "create");
    const boot = await createBoot({ directory, rootTypes: ["container", "note"] }, NO_HISTORY)();
    try {
      await boot.workspaces.importAsNew(boot.store.getState().tree);
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ rootType: "note" }));
      expect(boot.workspaces.root.getState().active).toBe("w2");
      expect(boot.store.getState().tree.type).toBe("note");
    } finally {
      boot.dispose();
    }
  });

  it("rootTypeProblem names an unregistered type and a rootType outside rootTypes", () => {
    expect(rootTypeProblem({ rootTypes: ["container", "nope"] })).toMatch(/nope is not registered/);
    expect(rootTypeProblem({ rootType: "note", rootTypes: ["container"] })).toMatch(
      /not one of rootTypes/,
    );
    expect(rootTypeProblem({ rootType: "note", rootTypes: ["container", "note"] })).toBeNull();
  });
});
