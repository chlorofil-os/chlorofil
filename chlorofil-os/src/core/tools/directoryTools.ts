/**
 * The directory tools (spec 07-commands §5, decision 108): `workspace.directory.list`,
 * `.create`, `.rename`, `.open` and `.delete`, registered by every boot with a directory; `list` and
 * `create` take `tenantId` (decision 315, a tenant outside `me.tenants` is `notMember`). They
 * change the root store and the storage through the boot's `WorkspaceLifecycle`, need no shell,
 * write no audit entry and are not undoable (a workspace delete is hard). A request the backend
 * refuses is named as the member tools name it (`memberRefusal`).
 */
import type { CommandRegistry } from "../commandTypes";
import { DEFAULT_CARD_TYPE, type WorkspaceId } from "../model";
import { type Refusal, refuse } from "../refusal";
import { ToolError } from "../toolResults";
import {
  LOCAL_TENANT,
  type TenantId,
  type WorkspaceDirectory,
  type WorkspaceEntry,
  type WorkspacesStore,
} from "../workspaces";
import { DESTRUCTIVE, IDEMPOTENT, MUTATING, READ_ONLY } from "./common";
import { via } from "./requestRefusal";

/**
 * What the tools change, implemented by the boot (shell-common/workspacesBoot.ts). `open`: the
 * switch (flush the active workspace, load the target, activate it); `rename`: through the slice
 * when loaded, else the directory; `remove`: the hard delete, opening the most recently opened
 * other first when it is the active one; `listed`: the directory's listing into the root store;
 * `openTenant`: the tenant switch (decision 313), before opening a workspace created in another
 * tenant; `rootTypes`: the types a workspace's root may have, default `[container]`, `rootType` the
 * one of a new workspace that names none (decision 298; absent = the directory's default).
 */
export interface WorkspaceLifecycle {
  readonly root: WorkspacesStore;
  readonly directory: WorkspaceDirectory;
  readonly open: (id: WorkspaceId) => Promise<true | Refusal>;
  readonly rename: (id: WorkspaceId, title: string) => Promise<void>;
  readonly remove: (id: WorkspaceId) => Promise<true | Refusal>;
  readonly listed: () => Promise<readonly WorkspaceEntry[]>;
  readonly openTenant?: (id: TenantId) => Promise<true | Refusal>;
  readonly rootTypes?: readonly string[];
  readonly rootType?: string;
}

export const WORKSPACE_NOT_FOUND = refuse("notFound", "Workspace not found");
export const LAST_WORKSPACE = refuse("lastWorkspace", "The last workspace cannot be deleted");
export const NOT_SAVED = refuse(
  "notSaved",
  "The current workspace could not be saved, so it stays open",
);
const NOT_OWNER = refuse(
  "notAllowed",
  "Only an owner of the workspace or a tenant admin can delete it",
);
const NOT_MANAGED = refuse("refused", "Workspaces can be added or deleted with an L1 backend only");

const TITLE = { type: "string", minLength: 1, maxLength: 200 } as const;
const TENANT_ID = { type: "string", minLength: 1, maxLength: 128 } as const;
const ROOT_TYPE = {
  type: "string",
  minLength: 1,
  maxLength: 128,
  description: "The root card's type, one this app allows; default the app's.",
} as const;
const NOT_MEMBER = refuse("notMember", "You are not a member of this tenant");
const WORKSPACE_ID = { type: "string", minLength: 1, maxLength: 128 } as const;

const ENTRY = {
  type: "object",
  properties: {
    id: { type: "string" },
    tenantId: { type: "string" },
    title: { type: "string" },
    rootType: { type: "string" },
    role: { type: "string" },
    createdAt: { type: "string" },
    openedAt: { type: "string" },
    pending: { type: "boolean" },
    active: { type: "boolean" },
  },
  required: ["id", "title"],
} as const;

/** Registers the directory tools; returns the unregister. */
export function registerDirectoryTools(
  registry: CommandRegistry,
  lifecycle: WorkspaceLifecycle,
): () => void {
  const { root, directory } = lifecycle;
  const known = (id: WorkspaceId): true | Refusal =>
    root.getState().directory.some((entry) => entry.id === id) ? true : WORKSPACE_NOT_FOUND;
  const manages = () => directory.manages?.() ?? true;
  const member = (id: TenantId | undefined): true | Refusal =>
    id === undefined || root.getState().tenants.some((t) => t.id === id) ? true : NOT_MEMBER;
  const { rootTypes = [DEFAULT_CARD_TYPE] } = lifecycle;
  const rootTypeFits = (type: string | undefined): true | Refusal =>
    type === undefined || rootTypes.includes(type)
      ? true
      : refuse("invalidArguments", `Root type ${type} is not one of ${rootTypes.join(", ")}`, {
          details: `/rootType must be one of ${rootTypes.join(", ")}`,
        });
  /**
   * Whether the user may delete `id` (decision 249): root `owner` or tenant `admin`. An entry
   * without a role (locally, below L4) says nothing against it; the implicit tenant `local` of a
   * backend without tenants makes nobody an admin.
   */
  const owns = (id: WorkspaceId): boolean => {
    const { directory: entries, tenants, activeTenant } = root.getState();
    const role = entries.find((entry) => entry.id === id)?.role;
    if (role === undefined || role === "owner") return true;
    return (
      activeTenant !== LOCAL_TENANT.id &&
      tenants.find((t) => t.id === activeTenant)?.role === "admin"
    );
  };
  const entryOut = (entry: WorkspaceEntry) => ({
    id: entry.id,
    tenantId: entry.tenantId,
    title: entry.title,
    ...(entry.rootType === undefined ? {} : { rootType: entry.rootType }),
    ...(entry.role === undefined ? {} : { role: entry.role }),
    createdAt: entry.createdAt,
    openedAt: entry.openedAt,
    ...(entry.pending ? { pending: true } : {}),
    ...(entry.id === root.getState().active ? { active: true } : {}),
  });
  const fail = (result: true | Refusal) => {
    if (result !== true) throw new ToolError(result);
  };

  const offs = [
    registry.register({
      name: "workspace.directory.list",
      title: "List workspaces",
      description:
        "Lists the workspaces of the open tenant (or of tenantId): id, title (the root's), your role, when created and last opened on this device, pending changes, which one is open.",
      inputSchema: {
        type: "object",
        properties: { tenantId: TENANT_ID },
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { workspaces: { type: "array", items: ENTRY } },
        required: ["workspaces"],
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      canCall: ({ tenantId }) => member(tenantId),
      handler: async ({ tenantId }) => {
        if (tenantId !== undefined && tenantId !== root.getState().activeTenant) {
          return { workspaces: (await via(() => directory.list(tenantId))).map(entryOut) };
        }
        await via(lifecycle.listed);
        return { workspaces: root.getState().directory.map(entryOut) };
      },
    }),
    registry.register({
      name: "workspace.directory.create",
      title: "New workspace",
      description:
        "Creates an empty workspace titled title (default: a numbered name) in the open tenant (or tenantId) and opens it unless open is false.",
      inputSchema: {
        type: "object",
        properties: {
          title: TITLE,
          open: { type: "boolean" },
          tenantId: TENANT_ID,
          rootType: ROOT_TYPE,
        },
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      canCall: ({ tenantId, rootType }) => {
        if (!manages()) return NOT_MANAGED;
        const fits = rootTypeFits(rootType);
        return fits === true ? member(tenantId) : fits;
      },
      handler: async ({ title, open, tenantId, rootType = lifecycle.rootType }) => {
        const other = tenantId !== undefined && tenantId !== root.getState().activeTenant;
        const entry = await via(() =>
          directory.create({
            ...(title === undefined ? {} : { title }),
            ...(tenantId === undefined ? {} : { tenantId }),
            ...(rootType === undefined ? {} : { rootType }),
          }),
        );
        if (other) {
          if (open === false || !lifecycle.openTenant) return { workspace: entryOut(entry) };
          fail(await lifecycle.openTenant(entry.tenantId));
        }
        await via(lifecycle.listed);
        if (open !== false) fail(await lifecycle.open(entry.id));
        const listed = root.getState().directory.find((e) => e.id === entry.id) ?? entry;
        return { workspace: entryOut(listed) };
      },
    }),
    registry.register({
      name: "workspace.directory.rename",
      title: "Rename workspace",
      description: "Renames a workspace: its root card's title.",
      inputSchema: {
        type: "object",
        properties: { workspaceId: WORKSPACE_ID, title: TITLE },
        required: ["workspaceId", "title"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant"],
      canCall: ({ workspaceId }) => known(workspaceId),
      handler: async ({ workspaceId, title }) => {
        await via(() => lifecycle.rename(workspaceId, title));
        return { workspaceId, title };
      },
    }),
    registry.register({
      name: "workspace.directory.open",
      title: "Open workspace",
      description:
        "Opens a workspace: saves the current one first (refused when that fails), then shows the other.",
      inputSchema: {
        type: "object",
        properties: { workspaceId: WORKSPACE_ID },
        required: ["workspaceId"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui"],
      canCall: ({ workspaceId }) => known(workspaceId),
      handler: async ({ workspaceId }) => {
        fail(await lifecycle.open(workspaceId));
        return { workspaceId };
      },
    }),
    registry.register({
      name: "workspace.directory.delete",
      title: "Delete workspace",
      description:
        "Deletes a workspace and every card in it, for good (not undoable); never the last one. Deleting the open one opens the most recently opened other.",
      inputSchema: {
        type: "object",
        properties: { workspaceId: WORKSPACE_ID },
        required: ["workspaceId"],
        additionalProperties: false,
      },
      annotations: DESTRUCTIVE,
      exposedTo: ["ui"],
      canCall: ({ workspaceId }) => {
        if (!manages()) return NOT_MANAGED;
        const exists = known(workspaceId);
        if (exists !== true) return exists;
        if (!owns(workspaceId)) return NOT_OWNER;
        return root.getState().directory.length > 1 ? true : LAST_WORKSPACE;
      },
      handler: async ({ workspaceId }) => {
        fail(await via(() => lifecycle.remove(workspaceId)));
        return { workspaceId };
      },
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
