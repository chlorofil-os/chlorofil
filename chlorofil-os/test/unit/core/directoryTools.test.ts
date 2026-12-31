/**
 * The directory tools against roles and a refusing backend (spec 07-commands §5.1, 05-shell §1.3,
 * decisions 249, 253): Delete only with root `owner` or tenant `admin` where the backend says a
 * role; a backend refusal keeps its meaning, from the backend directory's request to the tool.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBackendWorkspaceDirectory } from "@/core/browser/workspaces";
import type { Role } from "@/core/model";
import { ROOT_ID } from "@/core/model";
import { type Refusal, refusalOfResult } from "@/core/refusal";
import { createStore } from "@/core/store";
import { ProblemError } from "@/core/sync/problem";
import { registerDirectoryTools, type WorkspaceLifecycle } from "@/core/tools/directoryTools";
import {
  LOCAL_TENANT,
  type TenantEntry,
  type WorkspaceDirectory,
  type WorkspaceEntry,
  workspacesReducer,
} from "@/core/workspaces";
import { build, harness, memoryStorage, registerTestTypes } from "./fixtures";

registerTestTypes();

const AT = "2026-12-25T00:00:00.000Z";
const MEMBER: TenantEntry = { id: "acme", name: "Acme", role: "member" };
const ADMIN: TenantEntry = { id: "acme", name: "Acme", role: "admin" };

/** The tools over workspaces w1 (active) and w2 of `tenant`, the user's root role `role`. */
function setup(
  options: {
    readonly tenant?: TenantEntry;
    readonly role?: Role;
    readonly directory?: Partial<WorkspaceDirectory>;
  } = {},
) {
  const { tenant = MEMBER, role } = options;
  const { registry } = harness(build(["a", ROOT_ID]));
  const entry = (id: string): WorkspaceEntry => ({
    id,
    tenantId: tenant.id,
    title: id,
    createdAt: AT,
    openedAt: AT,
    ...(role === undefined ? {} : { role }),
  });
  const root = createStore(workspacesReducer, {
    me: { id: "ada", name: "Ada" },
    tenants: [tenant],
    activeTenant: tenant.id,
    active: "w1",
    spaces: { w1: { status: "loaded", state: build(["a", ROOT_ID]) } },
    directory: [entry("w1"), entry("w2")],
    device: {},
  });
  const directory: WorkspaceDirectory = {
    list: () => Promise.resolve(root.getState().directory),
    create: () => Promise.resolve(entry("w3")),
    rename: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    adapterFor: () => {
      throw new Error("not loaded here");
    },
    lastActive: () => undefined,
    setLastActive: () => undefined,
    ...options.directory,
  };
  const lifecycle: WorkspaceLifecycle = {
    root,
    directory,
    open: () => Promise.resolve(true),
    rename: (id, title) => directory.rename(id, title),
    remove: async (id) => {
      await directory.remove(id);
      return true;
    },
    listed: () => Promise.resolve(root.getState().directory),
  };
  registerDirectoryTools(registry, lifecycle);
  return { registry, root };
}

const codeOf = (checked: true | Refusal) => (checked === true ? true : checked.code);

describe("workspace.directory.delete by role (decision 249)", () => {
  const deletable = (options: Parameters<typeof setup>[0]) =>
    codeOf(
      setup(options).registry.checkCall("workspace.directory.delete", { workspaceId: "w2" }, "ui"),
    );

  it("is notAllowed to a viewer or an editor of the root", () => {
    expect(deletable({ role: "viewer" })).toBe("notAllowed");
    expect(deletable({ role: "editor" })).toBe("notAllowed");
    expect(deletable({ role: "editor", tenant: LOCAL_TENANT })).toBe("notAllowed");
  });

  it("is offered to a root owner, a tenant admin, and where no role is said", () => {
    expect(deletable({ role: "owner" })).toBe(true);
    expect(deletable({ role: "viewer", tenant: ADMIN })).toBe(true);
    expect(deletable({})).toBe(true);
    expect(deletable({ tenant: LOCAL_TENANT })).toBe(true);
  });
});

describe("a directory that does not manage workspaces (decision 324)", () => {
  const unmanaged = () => setup({ directory: { manages: () => false } }).registry;
  const calls = [
    ["workspace.directory.create", {}],
    ["workspace.directory.rename", { workspaceId: "w2", title: "Two" }],
    ["workspace.directory.delete", { workspaceId: "w2" }],
  ] as const;

  it("refuses create, rename and delete to every caller, in words that name the app", () => {
    const registry = unmanaged();
    for (const [name, args] of calls) {
      for (const caller of ["ui", "assistant"] as const) {
        if (caller === "assistant" && name === "workspace.directory.delete") continue;
        const checked = registry.checkCall(name, args, caller);
        expect(checked === true ? name : checked.reason).toBe(
          "This app does not let you add, rename or delete workspaces",
        );
      }
    }
  });

  it("still lists and opens them, and a managed one renames", () => {
    const registry = unmanaged();
    expect(registry.checkCall("workspace.directory.list", {}, "ui")).toBe(true);
    expect(registry.checkCall("workspace.directory.open", { workspaceId: "w2" }, "ui")).toBe(true);
    const managed = setup().registry;
    const rename = { workspaceId: "w2", title: "Two" };
    expect(managed.checkCall("workspace.directory.rename", rename, "ui")).toBe(true);
  });
});

describe("a backend refusal of a directory call (spec 07-commands §5.1)", () => {
  const problem = (slug: string) => ({
    type: `urn:chlorofil:problem:${slug}`,
    title: `Refused: ${slug}`,
    status: 403,
  });
  const CALLS = [
    ["list", { tenantId: "globex" }],
    ["create", { title: "New" }],
    ["rename", { workspaceId: "w2", title: "New" }],
    ["delete", { workspaceId: "w2" }],
  ] as const;

  /** The refusal codes of all four calls when the directory rejects with `error`. */
  async function codes(error: Error) {
    const reject = () => Promise.reject(error);
    const { registry, root } = setup({
      directory: { list: reject, create: reject, rename: reject, remove: reject },
    });
    root.dispatch({
      type: "principalSet",
      me: { id: "ada", name: "Ada" },
      tenants: [MEMBER, { id: "globex", name: "Globex", role: "member" }],
    });
    const found: Record<string, string | undefined> = {};
    for (const [name, args] of CALLS) {
      const result = await registry.callTool(`workspace.directory.${name}`, args, "ui");
      found[name] = refusalOfResult(result)?.code;
    }
    return found;
  }
  const all = (code: string) => ({ list: code, create: code, rename: code, delete: code });

  it("maps by its problem type, a network failure staying failed", async () => {
    expect(await codes(new ProblemError(problem("not-member")))).toEqual(all("notMember"));
    expect(await codes(new ProblemError(problem("forbidden")))).toEqual(all("notAllowed"));
    expect(await codes(new ProblemError(problem("not-implemented")))).toEqual(all("refused"));
    expect(await codes(new TypeError("Failed to fetch"))).toEqual(all("failed"));
  });

  describe("read by the backend directory", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** A backend directory whose `method` requests answer 403 `forbidden`. */
    function refusing(method: string) {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json", ETag: '"1"' },
        });
      const caps = {
        levels: ["L0", "L1"],
        features: {},
        auth: [{ type: "none" }],
        conflictPolicy: "client",
        limits: {},
      };
      vi.stubGlobal("localStorage", memoryStorage());
      vi.stubGlobal(
        "fetch",
        vi.fn((input: string, init?: RequestInit) => {
          if (new URL(input).pathname === "/capabilities") return Promise.resolve(json(caps));
          const refused = (init?.method ?? "GET") === method;
          return Promise.resolve(refused ? json(problem("forbidden"), 403) : json({}));
        }),
      );
      return createBackendWorkspaceDirectory({ baseUrl: "https://b.test", workspaceId: "A" });
    }

    it("keeps the problem of a refused rename or delete", async () => {
      const forbidden = { problem: { type: "urn:chlorofil:problem:forbidden" } };
      await expect(refusing("GET").rename("A", "New")).rejects.toMatchObject(forbidden);
      await expect(refusing("PATCH").rename("A", "New")).rejects.toMatchObject(forbidden);
      await expect(refusing("DELETE").remove("A")).rejects.toMatchObject(forbidden);
    });
  });
});
