/**
 * The tenant and member tools in the registry (spec 07-commands §5.1, decisions 253, 315, 316):
 * who sees them, the tenant list and switch, `create` behind `tenantCreate`, member writes refused
 * without L4, role checks per scope, and backend problems mapped to `lastOwner`, `lastAdmin`,
 * `notMember` and `notAllowed`; none of them writes an audit entry.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { refusalOfResult, type Refusal } from "@/core/refusal";
import { createStore } from "@/core/store";
import { ProblemError } from "@/core/sync/problem";
import {
  type MemberClient,
  type MemberScope,
  registerTenantTools,
  type TenantLifecycle,
} from "@/core/tools/tenantTools";
import {
  LOCAL_USER,
  type MemberEntry,
  type TenantEntry,
  workspacesReducer,
  type WorkspacesState,
} from "@/core/workspaces";
import { build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const ACME: TenantEntry = { id: "acme", name: "Acme", role: "admin" };
const GLOBEX: TenantEntry = { id: "globex", name: "Globex", role: "member" };
const AT = "2026-12-25T00:00:00.000Z";

/** A root store of tenants acme (active) and globex, workspace w1 loaded. */
function rootStore() {
  const state: WorkspacesState = {
    me: { id: "ada", name: "Ada" },
    tenants: [ACME, GLOBEX],
    activeTenant: "acme",
    active: "w1",
    spaces: { w1: { status: "loaded", state: build(["a", ROOT_ID]) } },
    directory: [{ id: "w1", tenantId: "acme", title: "One", createdAt: AT, openedAt: AT }],
    device: {},
  };
  return createStore(workspacesReducer, state);
}

const problem = (slug: string, status: number) =>
  new ProblemError({ type: `urn:chlorofil:problem:${slug}`, title: slug, status });

/** A member client of `members` whose writes reject with `refusal` when given. */
function client(members: MemberEntry[], refusal?: ProblemError): MemberClient {
  const answer = <T>(value: T) => (refusal ? Promise.reject(refusal) : Promise.resolve(value));
  return {
    list: () => Promise.resolve(members),
    invite: (email, role) => answer({ id: email, name: email, email, role }),
    setRole: (id, role) => answer({ id, name: id, role }),
    remove: () => answer(undefined),
  };
}

/** The tools over a fake lifecycle; `opened` records each tenant switch. */
function setup(options: {
  readonly creates?: boolean;
  readonly members?: (target: MemberScope) => MemberClient | Refusal;
}) {
  const { registry, audit } = harness(build(["a", ROOT_ID]));
  const root = rootStore();
  const opened: string[] = [];
  const lifecycle: TenantLifecycle = {
    root,
    open: (id) => {
      opened.push(id);
      return Promise.resolve(true);
    },
    principal: () => Promise.resolve(),
    get: (id) => {
      const tenant = root.getState().tenants.find((t) => t.id === id);
      return tenant ? Promise.resolve(tenant) : Promise.reject(problem("not-member", 403));
    },
    creates: () => options.creates ?? false,
    create: (name) => Promise.resolve({ id: "t-new", name, role: "admin" }),
    members:
      options.members ??
      (() => ({
        list: () => Promise.resolve([{ id: LOCAL_USER.id, name: "You", role: "admin" }]),
      })),
  };
  registerTenantTools(registry, lifecycle);
  return { registry, audit, root, opened };
}

describe("tenant tools (decision 315)", () => {
  it("are offered as the catalogue says: list and get to external, open to ui only", () => {
    const { registry } = setup({});
    const names = (caller: "ui" | "assistant" | "external") =>
      registry
        .listTools(caller)
        .map((t) => t.name)
        .filter((n) => n.startsWith("workspace.tenant.") || n.startsWith("workspace.members."));
    expect(names("external").sort()).toEqual(["workspace.tenant.get", "workspace.tenant.list"]);
    expect(names("assistant")).not.toContain("workspace.tenant.open");
    expect(names("assistant")).toContain("workspace.members.remove");
    expect(names("ui")).toHaveLength(8);
  });

  it("lists the tenants with the active one marked", async () => {
    const { registry } = setup({});
    const result = await registry.callTool("workspace.tenant.list", {}, "ui");
    expect(result.structuredContent).toEqual({
      tenants: [
        { id: "acme", name: "Acme", role: "admin", active: true },
        { id: "globex", name: "Globex", role: "member" },
      ],
    });
  });

  it("get defaults to the active tenant; a tenant outside me.tenants is notMember", async () => {
    const { registry } = setup({});
    const got = await registry.callTool("workspace.tenant.get", {}, "ui");
    expect(got.structuredContent).toEqual({
      tenant: { id: "acme", name: "Acme", role: "admin", active: true },
    });
    const other = await registry.callTool("workspace.tenant.get", { tenantId: "initech" }, "ui");
    expect(refusalOfResult(other)?.code).toBe("notMember");
  });

  it("open switches through the lifecycle; an unknown tenant is refused before it", async () => {
    const { registry, opened } = setup({});
    const done = await registry.callTool("workspace.tenant.open", { tenantId: "globex" }, "ui");
    expect(done.isError ?? false).toBe(false);
    const refused = await registry.callTool("workspace.tenant.open", { tenantId: "nope" }, "ui");
    expect(refusalOfResult(refused)?.code).toBe("notMember");
    expect(opened).toEqual(["globex"]);
  });

  it("create is refused without tenantCreate, and with it creates and opens", async () => {
    const without = setup({});
    expect(
      refusalOfResult(
        await without.registry.callTool("workspace.tenant.create", { name: "New" }, "ui"),
      )?.code,
    ).toBe("refused");
    const withIt = setup({ creates: true });
    const made = await withIt.registry.callTool("workspace.tenant.create", { name: "New" }, "ui");
    expect(made.structuredContent).toEqual({ tenant: { id: "t-new", name: "New", role: "admin" } });
    expect(withIt.opened).toEqual(["t-new"]);
    const kept = await withIt.registry.callTool(
      "workspace.tenant.create",
      { name: "Kept", open: false },
      "ui",
    );
    expect(kept.isError ?? false).toBe(false);
    expect(withIt.opened).toEqual(["t-new"]);
  });
});

describe("member tools (decision 316)", () => {
  it("without L4: list answers the user alone, writes are refused", async () => {
    const { registry } = setup({});
    const listed = await registry.callTool("workspace.members.list", { scope: "tenant" }, "ui");
    expect(listed.structuredContent).toEqual({
      members: [{ id: "local", name: "You", role: "admin" }],
    });
    const invite = await registry.callTool(
      "workspace.members.invite",
      { scope: "tenant", email: "bo@example.com", role: "member" },
      "ui",
    );
    expect(refusalOfResult(invite)?.code).toBe("refused");
  });

  it("resolves the scope: the active workspace and tenant by default, else notFound / notMember", async () => {
    const targets: MemberScope[] = [];
    const { registry } = setup({
      members: (target) => {
        targets.push(target);
        return client([]);
      },
    });
    await registry.callTool("workspace.members.list", { scope: "workspace" }, "ui");
    await registry.callTool(
      "workspace.members.list",
      { scope: "tenant", tenantId: "globex" },
      "ui",
    );
    expect(targets.at(0)).toEqual({ scope: "workspace", workspaceId: "w1" });
    expect(targets.at(-1)).toEqual({ scope: "tenant", tenantId: "globex" });
    const gone = await registry.callTool(
      "workspace.members.list",
      { scope: "workspace", workspaceId: "w9" },
      "ui",
    );
    expect(refusalOfResult(gone)?.code).toBe("notFound");
    const stranger = await registry.callTool(
      "workspace.members.list",
      { scope: "tenant", tenantId: "initech" },
      "ui",
    );
    expect(refusalOfResult(stranger)?.code).toBe("notMember");
  });

  it("a role must fit its scope", async () => {
    const { registry } = setup({ members: () => client([]) });
    const wrong = await registry.callTool(
      "workspace.members.invite",
      { scope: "workspace", email: "bo@example.com", role: "admin" },
      "ui",
    );
    expect(refusalOfResult(wrong)?.code).toBe("invalidArguments");
    const right = await registry.callTool(
      "workspace.members.invite",
      { scope: "workspace", email: "bo@example.com", role: "editor" },
      "ui",
    );
    expect(right.structuredContent).toEqual({
      member: {
        id: "bo@example.com",
        name: "bo@example.com",
        email: "bo@example.com",
        role: "editor",
      },
    });
  });

  it.each([
    ["last-owner", 409, "lastOwner"],
    ["last-admin", 409, "lastAdmin"],
    ["not-member", 403, "notMember"],
    ["forbidden", 403, "notAllowed"],
    ["validation-failed", 400, "refused"],
  ])("a backend %s is the refusal %s", async (slug, status, code) => {
    const { registry } = setup({ members: () => client([], problem(slug, status)) });
    const result = await registry.callTool(
      "workspace.members.setRole",
      { scope: "tenant", userId: "bo", role: "member" },
      "ui",
    );
    expect(refusalOfResult(result)?.code).toBe(code);
  });

  it("writes no audit entry and is not undoable", async () => {
    const { registry, audit } = setup({ members: () => client([]) });
    await registry.callTool("workspace.members.remove", { scope: "tenant", userId: "bo" }, "ui");
    await registry.callTool(
      "workspace.members.setRole",
      { scope: "workspace", userId: "bo", role: "viewer" },
      "ui",
    );
    expect(audit.getEntries()).toEqual([]);
  });
});
