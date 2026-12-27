/**
 * The directory tools against roles and a refusing backend (spec 07-commands §5.1, 05-shell §1.3,
 * decisions 249, 253): Delete only with root `owner` or tenant `admin` where the backend says a
 * role.
 */
import { describe, expect, it } from "vitest";
import type { Role } from "@/core/model";
import { ROOT_ID } from "@/core/model";
import type { Refusal } from "@/core/refusal";
import { createStore } from "@/core/store";
import { registerDirectoryTools, type WorkspaceLifecycle } from "@/core/tools/directoryTools";
import {
  LOCAL_TENANT,
  type TenantEntry,
  type WorkspaceDirectory,
  type WorkspaceEntry,
  workspacesReducer,
} from "@/core/workspaces";
import { build, harness, registerTestTypes } from "./fixtures";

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
