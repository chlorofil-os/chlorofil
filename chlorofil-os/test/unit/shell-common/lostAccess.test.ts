/**
 * The boot drops a workspace the backend no longer serves (spec 06-persistence-sync §9.6,
 * decisions 252, 300, 314): an adapter's `gone: "deleted"` (a 410 `workspace-gone`) or a re-listing
 * without it (lost access) moves the active tab to the most recently opened remaining workspace
 * with its notice, removes the entry and a deleted one's audit log, saves nothing more for it and
 * never loads that id again; losing the last one leaves the tenant without an active workspace
 * (the empty state, decision 319) until a create opens one or a re-listing brings some back.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersistedState, StorageAdapter } from "@/core/browser/storage";
import { refusalOfResult } from "@/core/refusal";
import { ROOT_ID, SAVED_STATUS, type SyncStatus, type WorkspaceState } from "@/core/model";
import type { TenantClient, WorkspaceDirectory, WorkspaceEntry } from "@/core/workspaces";
import { createBoot, NO_HISTORY } from "@/shell-common/boot";
import { build, memoryStorage, registerTestTypes } from "../core/fixtures";

registerTestTypes();

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The page the save loop and the device prefs listen to, as no-ops (Node has no DOM). */
function stubPage(): void {
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  vi.stubGlobal("window", target);
  vi.stubGlobal("localStorage", memoryStorage());
}

/** An adapter loading `start` that records saves and lets the test report a status. */
function adapter(start: WorkspaceState) {
  const saved: PersistedState[] = [];
  let report: ((status: SyncStatus) => void) | undefined;
  const loads = { count: 0 };
  const storage: StorageAdapter = {
    load: () => {
      loads.count++;
      return Promise.resolve(start);
    },
    save: (state) => {
      saved.push(state);
      return Promise.resolve();
    },
    onStatus: (listener) => {
      report = listener;
      listener(SAVED_STATUS);
      return () => {
        report = undefined;
      };
    },
  };
  return { storage, saved, loads, report: (status: SyncStatus) => report?.(status) };
}

const NO_TENANTS: TenantClient = {
  get: () => Promise.reject(new Error("none")),
  creates: () => false,
  create: () => Promise.reject(new Error("none")),
  managesMembers: () => false,
  members: () => Promise.resolve([]),
  addMember: () => Promise.reject(new Error("none")),
  setMemberRole: () => Promise.reject(new Error("none")),
  removeMember: () => Promise.reject(new Error("none")),
};

/** A backend-like directory (it has tenant operations) of `ids`, the first one last active. */
function directoryOf(ids: readonly string[]) {
  const entries: WorkspaceEntry[] = ids.map((id, i) => ({
    id,
    tenantId: "acme",
    title: id,
    createdAt: "2026-12-01T00:00:00.000Z",
    openedAt: `2026-12-0${String(9 - i)}T00:00:00.000Z`,
  }));
  const adapters = new Map<string, ReturnType<typeof adapter>>();
  const cleared: string[] = [];
  const created: string[] = [];
  const adapterOf = (id: string) => {
    let found = adapters.get(id);
    if (!found) {
      found = adapter(build([`${id}-card`, ROOT_ID]));
      adapters.set(id, found);
    }
    return found;
  };
  let relist: ((entries: readonly WorkspaceEntry[]) => void) | undefined;
  const directory: WorkspaceDirectory = {
    list: () => Promise.resolve([...entries]),
    create: () => {
      const id = `new-${String(created.length + 1)}`;
      created.push(id);
      const entry = { id, tenantId: "acme", title: id, createdAt: "", openedAt: "" };
      entries.push(entry);
      return Promise.resolve(entry);
    },
    rename: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    adapterFor: (id) => ({
      workspace: adapterOf(id).storage,
      audit: { load: () => [], save: () => undefined, clear: () => void cleared.push(id) },
    }),
    lastActive: () => ids[0],
    setLastActive: () => undefined,
    subscribe: (listener) => {
      relist = listener;
      return () => {
        relist = undefined;
      };
    },
    tenants: NO_TENANTS,
  };
  const drop = (id: string) => {
    entries.splice(
      entries.findIndex((e) => e.id === id),
      1,
    );
  };
  return {
    directory,
    adapterOf,
    cleared,
    created,
    drop,
    relist: () => relist?.([...entries]),
  };
}

/** Lets the queued drop, its switch and the store notifications run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 2));
}

const noticesOf = (state: WorkspaceState) => (state.notices ?? []).map((n) => n.text);

describe("a deleted workspace (410 workspace-gone, decision 314)", () => {
  it("moves the tab to the next workspace, drops the entry and the audit log, never loads it again", async () => {
    stubPage();
    const dir = directoryOf(["w1", "w2"]);
    const boot = await createBoot({ directory: dir.directory }, NO_HISTORY)();
    try {
      const root = boot.workspaces.root;
      expect(root.getState().active).toBe("w1");
      const savedBefore = dir.adapterOf("w1").saved.length;
      dir.drop("w1");
      dir.adapterOf("w1").report({ ...SAVED_STATUS, gone: "deleted" });
      await settle();
      expect(root.getState().active).toBe("w2");
      expect(root.getState().directory.map((e) => e.id)).toEqual(["w2"]);
      expect(Object.keys(root.getState().spaces)).toEqual(["w2"]);
      expect(dir.cleared).toEqual(["w1"]);
      expect(noticesOf(boot.store.getState())).toContain("This workspace was deleted");
      await boot.registry.callTool(
        "workspace.card.rename",
        { cardId: "w2-card", title: "x" },
        "ui",
      );
      await settle();
      expect(dir.adapterOf("w1").saved.length).toBe(savedBefore);
      expect(dir.adapterOf("w1").loads.count).toBe(1);
      const reopened = await boot.registry.callTool(
        "workspace.directory.open",
        { workspaceId: "w1" },
        "ui",
      );
      expect(refusalOfResult(reopened)?.code).toBe("notFound");
      expect(dir.adapterOf("w1").loads.count).toBe(1);
    } finally {
      boot.dispose();
    }
  });

  it("the last workspace gone: the empty state, nothing created; a create opens one (decision 319)", async () => {
    stubPage();
    const dir = directoryOf(["w1"]);
    const boot = await createBoot({ directory: dir.directory }, NO_HISTORY)();
    try {
      dir.drop("w1");
      dir.adapterOf("w1").report({ ...SAVED_STATUS, gone: "deleted" });
      await settle();
      let root = boot.workspaces.root.getState();
      expect(dir.created).toEqual([]);
      expect(root.active).toBe("");
      expect(root.directory).toEqual([]);
      expect(root.spaces).toEqual({});
      expect(root.activeTenant).toBe("local");
      const made = await boot.registry.callTool(
        "workspace.directory.create",
        { title: "Fresh" },
        "ui",
      );
      expect(made.isError).toBeFalsy();
      root = boot.workspaces.root.getState();
      expect(dir.created).toEqual(["new-1"]);
      expect(root.active).toBe("new-1");
      expect(dir.adapterOf("w1").loads.count).toBe(1);
    } finally {
      boot.dispose();
    }
  });

  it("in the empty state a re-listing with workspaces opens the most recent one", async () => {
    stubPage();
    const dir = directoryOf(["w1"]);
    const boot = await createBoot({ directory: dir.directory }, NO_HISTORY)();
    try {
      dir.drop("w1");
      dir.adapterOf("w1").report({ ...SAVED_STATUS, gone: "lost" });
      await settle();
      expect(boot.workspaces.root.getState().active).toBe("");
      await dir.directory.create();
      dir.relist();
      await settle();
      expect(boot.workspaces.root.getState().active).toBe("new-1");
    } finally {
      boot.dispose();
    }
  });
});

describe("lost access (decision 252)", () => {
  it("a re-listing without the active workspace moves the tab off with the notice", async () => {
    stubPage();
    const dir = directoryOf(["w1", "w2", "w3"]);
    const boot = await createBoot({ directory: dir.directory }, NO_HISTORY)();
    try {
      dir.drop("w1");
      dir.relist();
      await settle();
      const root = boot.workspaces.root.getState();
      expect(root.active).toBe("w2");
      expect(root.directory.map((e) => e.id)).toEqual(["w2", "w3"]);
      expect(dir.cleared).toEqual([]);
      expect(noticesOf(boot.store.getState())).toContain("You no longer have access");
    } finally {
      boot.dispose();
    }
  });

  it("the directory tool's listing without the active workspace moves the tab off the same way", async () => {
    stubPage();
    const dir = directoryOf(["w1", "w2", "w3"]);
    const boot = await createBoot({ directory: dir.directory }, NO_HISTORY)();
    try {
      dir.drop("w1");
      const result = await boot.registry.callTool("workspace.directory.list", {}, "ui");
      expect(result.isError).toBeFalsy();
      await settle();
      const root = boot.workspaces.root.getState();
      expect(root.active).toBe("w2");
      expect(root.directory.map((e) => e.id)).toEqual(["w2", "w3"]);
      expect(noticesOf(boot.store.getState())).toContain("You no longer have access");
    } finally {
      boot.dispose();
    }
  });

  it("an adapter's gone lost (403 not-member) is the same drop, the audit log kept", async () => {
    stubPage();
    const dir = directoryOf(["w1", "w2"]);
    const boot = await createBoot({ directory: dir.directory }, NO_HISTORY)();
    try {
      dir.adapterOf("w1").report({ ...SAVED_STATUS, gone: "lost" });
      await settle();
      expect(boot.workspaces.root.getState().active).toBe("w2");
      expect(dir.cleared).toEqual([]);
      expect(noticesOf(boot.store.getState())).toContain("You no longer have access");
    } finally {
      boot.dispose();
    }
  });
});
