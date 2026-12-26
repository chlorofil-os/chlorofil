/**
 * The tenant and member tools (spec 07-commands §5.1, decisions 253, 315, 316):
 * `workspace.tenant.list`, `.get`, `.open` (the tenant switch) and `.create` (feature
 * `tenantCreate`), and `workspace.members.list`, `.invite`, `.setRole`, `.remove` on a workspace's
 * root grants or a tenant's members. They work through the boot's `TenantLifecycle`, need no shell,
 * change no tree (so they write no local audit entry) and are not undoable. A backend refusal maps
 * by its problem type: `last-owner` `lastOwner`, `last-admin` `lastAdmin`, `not-member`
 * `notMember`, `forbidden` `notAllowed`, any other `refused` `{ problem }`; a network failure is
 * `failed`.
 */
import type { CommandRegistry } from "../commandTypes";
import type { JsonObject } from "../jsonSchema";
import type { WorkspaceId } from "../model";
import { messageOf, type Refusal, refuse } from "../refusal";
import { ProblemError } from "../sync/problem";
import { ToolError } from "../toolResults";
import type { MemberEntry, TenantEntry, TenantId, WorkspacesStore } from "../workspaces";
import { WORKSPACE_NOT_FOUND } from "./directoryTools";
import { DESTRUCTIVE, IDEMPOTENT, MUTATING, READ_ONLY } from "./common";

/**
 * The members of one scope (decision 316): `list` always; the writes only where the backend
 * manages members (L4), absent otherwise. Each rejects with a `ProblemError` for a refusal.
 */
export interface MemberClient {
  readonly list: () => Promise<readonly MemberEntry[]>;
  readonly invite?: (email: string, role: string) => Promise<MemberEntry>;
  readonly setRole?: (userId: string, role: string) => Promise<MemberEntry>;
  readonly remove?: (userId: string) => Promise<void>;
}

/** Which members a call names: a workspace's root grants, or a tenant's members. */
export type MemberScope =
  | { readonly scope: "workspace"; readonly workspaceId: WorkspaceId }
  | { readonly scope: "tenant"; readonly tenantId: TenantId };

/**
 * What the tools change, implemented by the boot (shell-common/workspacesBoot.ts). `open`: the
 * tenant switch (decision 313); `principal`: `me` and the tenants read again into the root store;
 * `get` / `create` a tenant (`creates`: feature `tenantCreate`); `members`: the member client of a
 * scope already checked to exist, or its refusal.
 */
export interface TenantLifecycle {
  readonly root: WorkspacesStore;
  readonly open: (id: TenantId) => Promise<true | Refusal>;
  readonly principal: () => Promise<void>;
  readonly get: (id: TenantId) => Promise<TenantEntry>;
  readonly creates: () => boolean;
  readonly create: (name: string) => Promise<TenantEntry>;
  readonly members: (target: MemberScope) => MemberClient | Refusal;
}

export const NOT_MEMBER = refuse("notMember", "You are not a member of this tenant");
const NO_TENANT_CREATE = refuse("refused", "This backend does not create tenants", {
  problem: "urn:chlorofil:problem:not-implemented",
});
const NO_MEMBERS = refuse("refused", "Members can be changed with an L4 backend only");

const WORKSPACE_ROLES: readonly string[] = ["viewer", "editor", "owner"];
const TENANT_ROLES: readonly string[] = ["member", "admin"];

const TENANT_ID = { type: "string", minLength: 1, maxLength: 128 } as const;
const WORKSPACE_ID = { type: "string", minLength: 1, maxLength: 128 } as const;
const USER_ID = { type: "string", minLength: 1, maxLength: 200 } as const;
const SCOPE = {
  type: "string",
  enum: ["workspace", "tenant"],
  description: "workspace: the root's grants; tenant: the tenant's members.",
} as const;
const ROLE = {
  type: "string",
  enum: ["viewer", "editor", "owner", "member", "admin"],
  description: "viewer, editor or owner on a workspace; member or admin in a tenant.",
} as const;
const TARGET = { scope: SCOPE, workspaceId: WORKSPACE_ID, tenantId: TENANT_ID } as const;

const TENANT = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    role: { type: "string" },
    active: { type: "boolean" },
  },
  required: ["id", "name", "role"],
} as const;

const MEMBER = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    email: { type: "string" },
    role: { type: "string" },
    inherited: { type: "boolean" },
  },
  required: ["id", "name", "role"],
} as const;

const REFUSAL_OF_PROBLEM: Readonly<Record<string, Refusal["code"]>> = {
  "urn:chlorofil:problem:last-owner": "lastOwner",
  "urn:chlorofil:problem:last-admin": "lastAdmin",
  "urn:chlorofil:problem:not-member": "notMember",
  "urn:chlorofil:problem:forbidden": "notAllowed",
};

/** A rejected tenant or member request as its refusal (decision 316). */
export function memberRefusal(error: unknown): Refusal {
  if (error instanceof ToolError) return error.refusal;
  if (error instanceof ProblemError) {
    const { type, title } = error.problem;
    const code = REFUSAL_OF_PROBLEM[type];
    return code
      ? refuse(code, title, { problem: type })
      : refuse("refused", title, { problem: type });
  }
  const message = messageOf(error);
  return refuse("failed", message, { message });
}

/** Runs `request`, a rejection becoming its refusal (`ToolError`). */
async function via<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw new ToolError(memberRefusal(error));
  }
}

const memberOut = (member: MemberEntry): JsonObject => ({
  id: member.id,
  name: member.name,
  ...(member.email === undefined ? {} : { email: member.email }),
  role: member.role,
  ...(member.inherited ? { inherited: true } : {}),
});

/** Registers the tenant and member tools; returns the unregister. */
export function registerTenantTools(
  registry: CommandRegistry,
  lifecycle: TenantLifecycle,
): () => void {
  const { root } = lifecycle;
  const member = (id: TenantId): true | Refusal =>
    root.getState().tenants.some((t) => t.id === id) ? true : NOT_MEMBER;
  const tenantOut = (tenant: TenantEntry): JsonObject => ({
    id: tenant.id,
    name: tenant.name,
    role: tenant.role,
    ...(tenant.id === root.getState().activeTenant ? { active: true } : {}),
  });
  const fail = (result: true | Refusal) => {
    if (result !== true) throw new ToolError(result);
  };

  /** The scope a call names, its default the active workspace or tenant; or the refusal. */
  const targetOf = (args: {
    readonly scope: "workspace" | "tenant";
    readonly workspaceId?: string;
    readonly tenantId?: string;
  }): MemberScope | Refusal => {
    const state = root.getState();
    if (args.scope === "tenant") {
      const tenantId = args.tenantId ?? state.activeTenant;
      const known = member(tenantId);
      return known === true ? { scope: "tenant", tenantId } : known;
    }
    const workspaceId = args.workspaceId ?? state.active;
    return state.directory.some((entry) => entry.id === workspaceId)
      ? { scope: "workspace", workspaceId }
      : WORKSPACE_NOT_FOUND;
  };
  const clientOf = (args: Parameters<typeof targetOf>[0]): MemberClient | Refusal => {
    const target = targetOf(args);
    return "kind" in target ? target : lifecycle.members(target);
  };
  const isRefusal = (value: MemberClient | Refusal): value is Refusal => "kind" in value;
  const roleFits = (scope: "workspace" | "tenant", role: string): true | Refusal =>
    (scope === "workspace" ? WORKSPACE_ROLES : TENANT_ROLES).includes(role)
      ? true
      : refuse("invalidArguments", `Role ${role} does not fit scope ${scope}`, {
          details: `/role must be one of ${(scope === "workspace" ? WORKSPACE_ROLES : TENANT_ROLES).join(", ")}`,
        });
  /** `canCall` of a write: the scope, the role when given, and a client that writes. */
  const writable = (
    args: Parameters<typeof targetOf>[0] & { readonly role?: string },
    write: "invite" | "setRole" | "remove",
  ): true | Refusal => {
    if (args.role !== undefined) {
      const fits = roleFits(args.scope, args.role);
      if (fits !== true) return fits;
    }
    const client = clientOf(args);
    if (isRefusal(client)) return client;
    return client[write] ? true : NO_MEMBERS;
  };
  const requireClient = (args: Parameters<typeof targetOf>[0]): MemberClient => {
    const client = clientOf(args);
    if (isRefusal(client)) throw new ToolError(client);
    return client;
  };

  const offs = [
    registry.register({
      name: "workspace.tenant.list",
      title: "List tenants",
      description:
        "Lists the tenants (accounts) you belong to: id, name, your role (member or admin), which one is open.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: { tenants: { type: "array", items: TENANT } },
        required: ["tenants"],
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      handler: async () => {
        await lifecycle.principal().catch(() => undefined);
        return { tenants: root.getState().tenants.map(tenantOut) };
      },
    }),
    registry.register({
      name: "workspace.tenant.get",
      title: "Get tenant",
      description: "One tenant you belong to (default the open one): id, name, your role.",
      inputSchema: {
        type: "object",
        properties: { tenantId: TENANT_ID },
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { tenant: TENANT },
        required: ["tenant"],
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      canCall: ({ tenantId }) => member(tenantId ?? root.getState().activeTenant),
      handler: async ({ tenantId }) => {
        const id = tenantId ?? root.getState().activeTenant;
        const tenant = await via(() => lifecycle.get(id));
        return { tenant: tenantOut(tenant) };
      },
    }),
    registry.register({
      name: "workspace.tenant.open",
      title: "Switch tenant",
      description:
        "Switches to another tenant: saves every open workspace first (refused when that fails), then opens that tenant's last workspace.",
      inputSchema: {
        type: "object",
        properties: { tenantId: TENANT_ID },
        required: ["tenantId"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui"],
      canCall: ({ tenantId }) => member(tenantId),
      handler: async ({ tenantId }) => {
        fail(await lifecycle.open(tenantId));
        return { tenantId };
      },
    }),
    registry.register({
      name: "workspace.tenant.create",
      title: "New tenant",
      description:
        "Creates a tenant named name with you as its admin, and switches to it unless open is false.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 1, maxLength: 200 },
          open: { type: "boolean" },
        },
        required: ["name"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      canCall: () => (lifecycle.creates() ? true : NO_TENANT_CREATE),
      handler: async ({ name, open }) => {
        const tenant = await via(() => lifecycle.create(name));
        await lifecycle.principal().catch(() => undefined);
        if (open !== false) fail(await lifecycle.open(tenant.id));
        return { tenant: tenantOut(tenant) };
      },
    }),
    registry.register({
      name: "workspace.members.list",
      title: "List members",
      description:
        "Lists the members of a workspace (scope workspace: who holds a role on its root) or of a tenant (scope tenant), with their roles.",
      inputSchema: {
        type: "object",
        properties: TARGET,
        required: ["scope"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { members: { type: "array", items: MEMBER } },
        required: ["members"],
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant"],
      canCall: (args) => {
        const client = clientOf(args);
        return isRefusal(client) ? client : true;
      },
      handler: async (args) => {
        const members = await via(() => requireClient(args).list());
        return { members: members.map(memberOut) };
      },
    }),
    registry.register({
      name: "workspace.members.invite",
      title: "Invite member",
      description:
        "Invites someone by email with a role: viewer, editor or owner on a workspace, member or admin in a tenant.",
      inputSchema: {
        type: "object",
        properties: {
          ...TARGET,
          email: { type: "string", format: "email", maxLength: 320 },
          role: ROLE,
        },
        required: ["scope", "email", "role"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      canCall: (args) => writable(args, "invite"),
      handler: async (args) => {
        const added = await via(() => {
          const invite = requireClient(args).invite;
          if (!invite) throw new ToolError(NO_MEMBERS);
          return invite(args.email, args.role);
        });
        return { member: memberOut(added) };
      },
    }),
    registry.register({
      name: "workspace.members.setRole",
      title: "Change member role",
      description: "Sets a member's role (userId from workspace.members.list).",
      inputSchema: {
        type: "object",
        properties: { ...TARGET, userId: USER_ID, role: ROLE },
        required: ["scope", "userId", "role"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant"],
      canCall: (args) => writable(args, "setRole"),
      handler: async (args) => {
        const changed = await via(() => {
          const setRole = requireClient(args).setRole;
          if (!setRole) throw new ToolError(NO_MEMBERS);
          return setRole(args.userId, args.role);
        });
        return { member: memberOut(changed) };
      },
    }),
    registry.register({
      name: "workspace.members.remove",
      title: "Remove member",
      description:
        "Removes a member: their role on the workspace's root, or their membership of the tenant (and with it their grants in its workspaces).",
      inputSchema: {
        type: "object",
        properties: { ...TARGET, userId: USER_ID },
        required: ["scope", "userId"],
        additionalProperties: false,
      },
      annotations: DESTRUCTIVE,
      exposedTo: ["ui", "assistant"],
      canCall: (args) => writable(args, "remove"),
      handler: async (args) => {
        await via(() => {
          const remove = requireClient(args).remove;
          if (!remove) throw new ToolError(NO_MEMBERS);
          return remove(args.userId);
        });
        return { userId: args.userId };
      },
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
