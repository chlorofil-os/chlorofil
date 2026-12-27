/**
 * Tenants and members in the shell (spec 05-shell §1.3, decisions 317–319): the workspace menu's
 * Tenants group only with more than one tenant, its radio items switching tenants; a switch into a
 * tenant without workspaces is the empty state (no workspace created) and New workspace there opens
 * one; the Members tab's controller lists a scope, changes a role, shows a `lastAdmin` refusal
 * inline, keeps a member's rows read-only, and offers the tab only where member writes are.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StorageAdapter } from "@/core/browser/storage";
import { createStore, DEFAULT_LAYOUT_OPTIONS } from "@/core";
import { ROOT_ID, SAVED_STATUS, type WorkspaceState } from "@/core/model";
import { ProblemError } from "@/core/sync/problem";
import type {
  MemberEntry,
  TenantClient,
  TenantEntry,
  WorkspaceDirectory,
  WorkspaceEntry,
} from "@/core/workspaces";
import { LOCAL_TENANT, workspacesReducer } from "@/core/workspaces";
import { createBoot, NO_HISTORY } from "@/shell-common/boot";
import { DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import {
  createMembersController,
  emptyTenantView,
  membersOffered,
  tenantChoices,
} from "@/shell-common/tenancy";
import { workspaceMenuGroups } from "@/shell-common/workspaceMenu";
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

/** An adapter that loads `start` and saves nowhere. */
function adapter(start: WorkspaceState): StorageAdapter {
  return {
    load: () => Promise.resolve(start),
    save: () => Promise.resolve(),
    onStatus: (listener) => {
      listener(SAVED_STATUS);
      return () => undefined;
    },
  };
}

const ME = { id: "ada", name: "Ada" };

/** A tenant client whose members are `members` (L4), `last-admin` on demoting the only admin. */
function tenantClient(members: MemberEntry[]): TenantClient {
  return {
    get: (id) => Promise.resolve({ id, name: id, role: "admin" }),
    creates: () => false,
    create: () => Promise.reject(new Error("none")),
    managesMembers: () => true,
    members: () => Promise.resolve([...members]),
    addMember: (_id, principal, role) => {
      const added = {
        id: principal.kind === "email" ? principal.email : principal.id,
        name: "New",
        role,
      };
      members.push(added);
      return Promise.resolve(added);
    },
    setMemberRole: (_id, userId, role) => {
      const admins = members.filter((m) => m.role === "admin");
      if (role === "member" && admins.length === 1 && admins[0]?.id === userId) {
        return Promise.reject(
          new ProblemError({
            type: "urn:chlorofil:problem:last-admin",
            title: "The tenant needs at least one admin",
            status: 409,
          }),
        );
      }
      const index = members.findIndex((m) => m.id === userId);
      const current = members[index];
      if (!current) return Promise.reject(new Error("no such member"));
      const changed = { ...current, role };
      members[index] = changed;
      return Promise.resolve(changed);
    },
    removeMember: (_id, userId) => {
      members.splice(
        members.findIndex((m) => m.id === userId),
        1,
      );
      return Promise.resolve();
    },
  };
}

/** A backend-like directory over `tenants`, each tenant's workspaces in `byTenant`. */
function directoryOf(
  tenants: readonly TenantEntry[],
  byTenant: Record<string, string[]>,
  client: TenantClient,
) {
  let active = tenants[0]?.id ?? "local";
  const created: string[] = [];
  const entryOf = (id: string, tenantId: string): WorkspaceEntry => ({
    id,
    tenantId,
    title: id,
    createdAt: "2026-12-01T00:00:00.000Z",
    openedAt: "2026-12-01T00:00:00.000Z",
  });
  const directory: WorkspaceDirectory = {
    principal: () => Promise.resolve({ me: ME, tenants }),
    tenant: () => active,
    activateTenant: (id) => {
      active = id;
    },
    list: (tenantId) =>
      Promise.resolve((byTenant[tenantId ?? active] ?? []).map((id) => entryOf(id, active))),
    create: (options) => {
      const id = `new-${String(created.length + 1)}`;
      created.push(id);
      const tenantId = options?.tenantId ?? active;
      (byTenant[tenantId] ??= []).push(id);
      return Promise.resolve({ ...entryOf(id, tenantId), title: options?.title ?? id });
    },
    rename: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    adapterFor: (id) => ({
      workspace: adapter(build([`${id}-card`, ROOT_ID])),
      audit: { load: () => [], save: () => undefined, clear: () => undefined },
    }),
    lastActive: () => undefined,
    setLastActive: () => undefined,
    tenants: client,
  };
  return { directory, created };
}

const ACME: TenantEntry = { id: "acme", name: "Acme", role: "admin" };
const GLOBEX: TenantEntry = { id: "globex", name: "Globex", role: "admin" };

/** Lets queued switches and the store notifications run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 2));
}

describe("tenant chrome (decision 317)", () => {
  it("tenantChoices: null with one tenant, else each tenant with the active one checked", () => {
    expect(tenantChoices({ tenants: [ACME], activeTenant: "acme" })).toBeNull();
    expect(tenantChoices({ tenants: [ACME, GLOBEX], activeTenant: "globex" })).toEqual([
      { id: "acme", label: "Acme", checked: false },
      { id: "globex", label: "Globex", checked: true },
    ]);
  });

  it("the workspace menu's Tenants group switches tenants; none with one tenant", async () => {
    stubPage();
    const { directory } = directoryOf(
      [ACME, GLOBEX],
      { acme: ["a1"], globex: ["g1"] },
      tenantClient([]),
    );
    const boot = await createBoot({ directory }, NO_HISTORY)();
    try {
      const root = boot.workspaces.root;
      const groupsOf = (tenants: readonly TenantEntry[]) => {
        const state = root.getState();
        return workspaceMenuGroups({
          registry: boot.registry,
          strings: S,
          theme: "dark",
          layout: "cards",
          layoutOptions: DEFAULT_LAYOUT_OPTIONS,
          panelOpen: true,
          assistantOpen: false,
          tree: () => boot.store.getState().tree,
          workspaces: {
            directory: state.directory,
            active: state.active,
            manage: () => undefined,
            tenants,
            activeTenant: state.activeTenant,
            me: state.me,
          },
        });
      };
      expect(groupsOf([ACME]).some((g) => g.key === "tenants")).toBe(false);
      const [first] = groupsOf([ACME, GLOBEX]);
      expect(first?.key).toBe("tenants");
      expect(first?.label).toBe("Tenants · Ada");
      expect(first?.items.map((i) => [i.label, i.checked])).toEqual([
        ["Acme", true],
        ["Globex", false],
      ]);
      first?.items[1]?.onSelect();
      await settle();
      expect(root.getState().activeTenant).toBe("globex");
      expect(root.getState().active).toBe("g1");
    } finally {
      boot.dispose();
    }
  });
});

describe("empty tenant (decision 319)", () => {
  it("a switch into a tenant without workspaces creates none; New workspace opens one there", async () => {
    stubPage();
    const { directory, created } = directoryOf(
      [ACME, GLOBEX],
      { acme: ["a1"], globex: [] },
      tenantClient([]),
    );
    const boot = await createBoot({ directory }, NO_HISTORY)();
    try {
      const root = boot.workspaces.root;
      const opened = await boot.registry.callTool(
        "workspace.tenant.open",
        { tenantId: "globex" },
        "ui",
      );
      expect(opened.isError).toBeFalsy();
      const state = root.getState();
      expect(created).toEqual([]);
      expect(state.activeTenant).toBe("globex");
      expect(state.active).toBe("");
      expect(state.spaces).toEqual({});
      const view = emptyTenantView(state, S);
      expect(view?.title).toBe("No workspaces in Globex");
      expect(view?.tenants?.map((t) => t.id)).toEqual(["acme", "globex"]);
      const made = await boot.registry.callTool(
        "workspace.directory.create",
        { title: "Fresh" },
        "ui",
      );
      expect(made.isError).toBeFalsy();
      expect(root.getState().active).toBe("new-1");
      expect(emptyTenantView(root.getState(), S)).toBeNull();
    } finally {
      boot.dispose();
    }
  });
});

describe("why a tenant became empty (spec 06-persistence-sync §9.6, decisions 314, 319)", () => {
  type Listen = NonNullable<WorkspaceDirectory["subscribe"]>;
  type ListenPrincipal = NonNullable<WorkspaceDirectory["subscribePrincipal"]>;

  /** A boot on `acme` (workspace a1) with its directory's and its adapter's listeners. */
  async function bootLosing(tenants: readonly TenantEntry[]) {
    stubPage();
    const byTenant: Record<string, string[]> = { acme: ["a1"], globex: [] };
    const { directory } = directoryOf(tenants, byTenant, tenantClient([]));
    const tell: {
      list?: Parameters<Listen>[0];
      principal?: Parameters<ListenPrincipal>[0];
      status?: Parameters<NonNullable<StorageAdapter["onStatus"]>>[0];
    } = {};
    const boot = await createBoot(
      {
        directory: {
          ...directory,
          subscribe: (listener) => {
            tell.list = listener;
            return () => undefined;
          },
          subscribePrincipal: (listener) => {
            tell.principal = listener;
            return () => undefined;
          },
          adapterFor: (id) => {
            const storage = directory.adapterFor(id);
            return {
              ...storage,
              workspace: {
                ...storage.workspace,
                onStatus: (listener) => {
                  tell.status = listener;
                  listener(SAVED_STATUS);
                  return () => undefined;
                },
              },
            };
          },
        },
      },
      NO_HISTORY,
    )();
    const view = () => emptyTenantView(boot.workspaces.root.getState(), S);
    return { boot, tell, view, byTenant };
  }

  it("says that access to the last workspace was lost, until a workspace is open again", async () => {
    const { boot, tell, view, byTenant } = await bootLosing([ACME, GLOBEX]);
    try {
      byTenant["acme"] = [];
      tell.list?.([]);
      await settle();
      expect(view()?.body).toBe(`You no longer have access. ${S.emptyTenantBody}`);
      await boot.registry.callTool("workspace.directory.create", { title: "Fresh" }, "ui");
      expect(view()).toBeNull();
      await boot.registry.callTool("workspace.tenant.open", { tenantId: "globex" }, "ui");
      expect(view()?.body).toBe(S.emptyTenantBody);
    } finally {
      boot.dispose();
    }
  });

  it("says that the last workspace was deleted", async () => {
    const { boot, tell, view } = await bootLosing([ACME]);
    try {
      tell.status?.({ ...SAVED_STATUS, gone: "deleted" });
      await settle();
      expect(view()?.body).toBe(`This workspace was deleted. ${S.emptyTenantBody}`);
    } finally {
      boot.dispose();
    }
  });

  it("says that access to the tenant was lost when the next one is empty", async () => {
    const { boot, tell, view } = await bootLosing([ACME, GLOBEX]);
    try {
      tell.principal?.({ me: ME, tenants: [GLOBEX] });
      await settle();
      expect(view()?.tenantId).toBe("globex");
      expect(view()?.body).toBe(`You no longer have access. ${S.emptyTenantBody}`);
    } finally {
      boot.dispose();
    }
  });
});

describe("the Members tab (decision 318)", () => {
  it("lists the tenant's members, changes a role and shows last-admin inline", async () => {
    stubPage();
    const members: MemberEntry[] = [
      { id: "ada", name: "Ada", role: "admin" },
      { id: "bob", name: "Bob", email: "bob@example.com", role: "member" },
    ];
    const { directory } = directoryOf([ACME, GLOBEX], { acme: ["a1"] }, tenantClient(members));
    const boot = await createBoot({ directory }, NO_HISTORY)();
    const controller = createMembersController(boot.registry, boot.workspaces.root, S);
    const stop = controller.start();
    try {
      expect(membersOffered(boot.registry)).toBe(true);
      controller.setScope("tenant");
      await settle();
      let view = controller.snapshot();
      expect(view.scopes.map((s) => s.value)).toEqual(["workspace", "tenant"]);
      expect(view.roles.map((r) => r.value)).toEqual(["member", "admin"]);
      expect(view.rows.map((r) => [r.id, r.role, r.you, r.lockedReason])).toEqual([
        ["ada", "admin", true, null],
        ["bob", "member", false, null],
      ]);
      await controller.setRole("bob", "admin");
      expect(members.find((m) => m.id === "bob")?.role).toBe("admin");
      await controller.setRole("bob", "member");
      await controller.setRole("ada", "member");
      view = controller.snapshot();
      expect(view.error).toBe(S.membersLastAdmin);
      expect(view.rows.find((r) => r.id === "ada")?.role).toBe("admin");
      expect(await controller.invite("cy@example.com", "member")).toBe(true);
      expect(controller.snapshot().error).toBeNull();
      expect(controller.snapshot().rows.map((r) => r.id)).toContain("cy@example.com");
      await controller.remove("cy@example.com");
      expect(controller.snapshot().rows.map((r) => r.id)).not.toContain("cy@example.com");
    } finally {
      stop();
      boot.dispose();
    }
  });

  it("a tenant member sees the workspace scope only, read-only", async () => {
    stubPage();
    const member: TenantEntry = { id: "acme", name: "Acme", role: "member" };
    const { directory } = directoryOf([member], { acme: ["a1"] }, tenantClient([]));
    const boot = await createBoot({ directory }, NO_HISTORY)();
    const root = createStore(workspacesReducer, {
      ...boot.workspaces.root.getState(),
      directory: boot.workspaces.root
        .getState()
        .directory.map((e) => ({ ...e, role: "editor" as const })),
    });
    const controller = createMembersController(boot.registry, root, S);
    const stop = controller.start();
    try {
      await settle();
      const view = controller.snapshot();
      expect(view.scope).toBe("workspace");
      expect(view.scopes).toEqual([]);
      expect(view.editable).toBe(false);
      expect(view.rows.map((r) => r.lockedReason)).toEqual([S.memberReadOnly]);
    } finally {
      stop();
      boot.dispose();
    }
  });
});

describe("a workspace list that arrives during a tenant switch (decision 313)", () => {
  /** A boot on `acme` whose directory lists `globex` to its listener while it is being opened. */
  async function bootRelisting(fails: boolean) {
    stubPage();
    const { directory } = directoryOf(
      [ACME, GLOBEX],
      { acme: ["a1", "a2"], globex: ["g1"] },
      tenantClient([]),
    );
    let tell: ((entries: readonly WorkspaceEntry[]) => void) | undefined;
    const boot = await createBoot(
      {
        directory: {
          ...directory,
          list: async (tenantId) => {
            const entries = await directory.list(tenantId);
            if (directory.tenant?.() === "globex") {
              tell?.(entries);
              if (fails) throw new Error("offline");
            }
            return entries;
          },
          subscribe: (listener) => {
            tell = listener;
            return () => {
              tell = undefined;
            };
          },
        },
      },
      NO_HISTORY,
    )();
    const open = (tenantId: string) =>
      boot.registry.callTool("workspace.tenant.open", { tenantId }, "ui");
    return { boot, open, root: boot.workspaces.root };
  }

  it("keeps the workspaces of the tenant it leaves: switching back opens them", async () => {
    const { boot, open, root } = await bootRelisting(false);
    try {
      expect((await open("globex")).isError).toBeFalsy();
      await settle();
      expect(root.getState().active).toBe("g1");
      expect((await open("acme")).isError).toBeFalsy();
      await settle();
      expect(root.getState().directory.map((e) => e.id)).toEqual(["a1", "a2"]);
      expect(root.getState().active).toBe("a1");
    } finally {
      boot.dispose();
    }
  });

  it("a switch that fails keeps the open workspace and the tenant's own list", async () => {
    const { boot, open, root } = await bootRelisting(true);
    try {
      expect((await open("globex")).isError).toBe(true);
      await settle();
      expect(root.getState().activeTenant).toBe("acme");
      expect(root.getState().active).toBe("a1");
      expect(root.getState().directory.map((e) => e.id)).toEqual(["a1", "a2"]);
    } finally {
      boot.dispose();
    }
  });
});

describe("a delete the backend refuses (spec 05-shell §1.3)", () => {
  it("keeps the workspace with its unsaved edits", async () => {
    stubPage();
    const { directory } = directoryOf([ACME], { acme: ["a1", "a2"] }, tenantClient([]));
    const boot = await createBoot(
      { directory: { ...directory, remove: () => Promise.reject(new Error("forbidden")) } },
      NO_HISTORY,
    )();
    try {
      const { registry, store, workspaces } = boot;
      const opened = await registry.callTool(
        "workspace.directory.open",
        { workspaceId: "a2" },
        "ui",
      );
      expect(opened.isError).toBeFalsy();
      workspaces.root.dispatch({
        type: "rename",
        id: "a1-card",
        title: "Edited",
        stamp: { at: "2026-12-26T00:00:00.000Z", by: "local" },
        workspaceId: "a1",
      });
      const refused = await registry.callTool(
        "workspace.directory.delete",
        { workspaceId: "a1" },
        "ui",
      );
      expect(refused.isError).toBe(true);
      expect(workspaces.root.getState().directory.map((e) => e.id)).toEqual(["a1", "a2"]);
      const back = await registry.callTool("workspace.directory.open", { workspaceId: "a1" }, "ui");
      expect(back.isError).toBeFalsy();
      expect(store.getState().tree.children[0]?.title).toBe("Edited");
    } finally {
      boot.dispose();
    }
  });
});

describe("the first principal read after an offline start (decision 313)", () => {
  it("opens the directory's tenant, not the first one, without the lost-access notice", async () => {
    stubPage();
    const { directory } = directoryOf(
      [LOCAL_TENANT],
      { local: ["w1"], acme: ["a1"], globex: ["w1", "g2"] },
      tenantClient([]),
    );
    let tell: ((read: { me: typeof ME; tenants: readonly TenantEntry[] }) => void) | undefined;
    const boot = await createBoot(
      {
        directory: {
          ...directory,
          subscribePrincipal: (listener) => {
            tell = listener;
            return () => {
              tell = undefined;
            };
          },
        },
      },
      NO_HISTORY,
    )();
    try {
      expect(boot.workspaces.root.getState().activeTenant).toBe("local");
      directory.activateTenant?.("globex");
      tell?.({ me: ME, tenants: [ACME, GLOBEX] });
      await settle();
      const root = boot.workspaces.root.getState();
      expect(root.activeTenant).toBe("globex");
      expect(root.active).toBe("w1");
      expect(root.directory.map((e) => e.id)).toEqual(["w1", "g2"]);
      const notices = (boot.store.getState().notices ?? []).map((n) => n.text);
      expect(notices).not.toContain("You no longer have access");
    } finally {
      boot.dispose();
    }
  });
});
