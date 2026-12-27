/**
 * Tenants and members as every shell draws them (spec 05-shell §1.3, decisions 317–319): the
 * tenant choices of the workspace menu's Tenants group and the tenant picker (more than one tenant
 * only), the tenant switch, whether Manage workspaces offers its Members tab, the empty state of a
 * tenant without workspaces, and the Members tab's controller (`createMembersController`): the
 * scope, the rows with their role and whether they can be changed, the invite, role change and
 * remove as `workspace.members.*` registry calls with caller `ui`, and the inline refusal.
 * Framework-free.
 */
import {
  type CommandRegistry,
  isPlainObject,
  type JsonObject,
  refusalOfResult,
  type TenantEntry,
  type TenantId,
  type ToolResult,
  watch,
  type WorkspacesState,
  type WorkspacesStore,
} from "@/core";
import { GONE_MESSAGES } from "@/core/sync/problem";
import { type Controller, createController } from "./controller";
import { roleLabel } from "./share";
import { fill, resultText, type ShellStrings } from "./strings";

/** One tenant as a radio item or a picker option. */
export interface TenantChoice {
  readonly id: TenantId;
  readonly label: string;
  readonly checked: boolean;
}

/** The tenants as choices, the active one checked; null with one tenant (decision 317). */
export function tenantChoices(
  state: Pick<WorkspacesState, "tenants" | "activeTenant">,
): readonly TenantChoice[] | null {
  if (state.tenants.length < 2) return null;
  return state.tenants.map((tenant: TenantEntry) => ({
    id: tenant.id,
    label: tenant.name,
    checked: tenant.id === state.activeTenant,
  }));
}

/** The tenant switch (`workspace.tenant.open`, caller `ui`); true once `id` is the active one. */
export async function openTenant(registry: CommandRegistry, id: TenantId): Promise<boolean> {
  const result = await registry.callTool("workspace.tenant.open", { tenantId: id }, "ui");
  return !result.isError;
}

/**
 * The tenant picker's choice (`openTenant`): refused, `select` goes back to the active tenant, as
 * no state change redraws it.
 */
export async function pickTenant(
  registry: CommandRegistry,
  root: WorkspacesStore | undefined,
  select: { value: string },
): Promise<void> {
  const opened = await openTenant(registry, select.value);
  if (!opened && root) select.value = root.getState().activeTenant;
}

/** A member row's role choice: once written or refused, `select` shows the role in force. */
export async function pickRole(
  controller: MembersController,
  userId: string,
  select: { value: string },
): Promise<void> {
  await controller.setRole(userId, select.value);
  const row = controller.snapshot().rows.find((r) => r.id === userId);
  if (row) select.value = row.role;
}

/**
 * Whether Manage workspaces shows its Members tab (decision 318): a scope's member writes are
 * offered (`workspace.members.setRole` passes `canCall` for the active workspace or tenant).
 */
export function membersOffered(registry: CommandRegistry): boolean {
  return (
    [
      ["workspace", "viewer"],
      ["tenant", "member"],
    ] as const
  ).some(
    ([scope, role]) =>
      registry.checkCall("workspace.members.setRole", { scope, userId: "-", role }, "ui") === true,
  );
}

/** The empty state of a tenant without workspaces (decision 319). */
export interface EmptyTenantView {
  readonly tenantId: TenantId;
  readonly title: string;
  readonly body: string;
  /** The tenant picker's options; null with one tenant. */
  readonly tenants: readonly TenantChoice[] | null;
}

/**
 * The empty state while the active tenant has no active workspace; null otherwise. Its body starts
 * with why, when the last workspace was deleted or its access lost (decision 314).
 */
export function emptyTenantView(
  state: WorkspacesState,
  strings: ShellStrings,
): EmptyTenantView | null {
  if (state.active !== "") return null;
  const tenant = state.tenants.find((t) => t.id === state.activeTenant)?.name ?? state.activeTenant;
  return {
    tenantId: state.activeTenant,
    title: fill(strings.emptyTenantTitle, { tenant }),
    body: state.emptied
      ? `${GONE_MESSAGES[state.emptied]}. ${strings.emptyTenantBody}`
      : strings.emptyTenantBody,
    tenants: tenantChoices(state),
  };
}

/** A new workspace titled `title` (blank: a numbered name), opened; true once it is. */
export async function createWorkspace(registry: CommandRegistry, title: string): Promise<boolean> {
  const trimmed = title.trim();
  const result = await registry.callTool(
    "workspace.directory.create",
    trimmed ? { title: trimmed } : {},
    "ui",
  );
  return !result.isError;
}

/** Whose members the Members tab shows: the active workspace's root grants, or the tenant's. */
export type MembersScope = "workspace" | "tenant";

/** One role as a select option. */
export interface RoleChoice {
  readonly value: string;
  readonly label: string;
}

/** One member row of the Members tab. */
export interface MemberRow {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: string;
  /** The user's own row ("You"). */
  readonly you: boolean;
  /** Why the role select and Remove are disabled (read-only, inherited); null when they work. */
  readonly lockedReason: string | null;
}

/** The Members tab's state. */
export interface MembersSnapshot {
  readonly scope: MembersScope;
  /** The scope select's options; empty when only the workspace scope applies. */
  readonly scopes: readonly { readonly value: MembersScope; readonly label: string }[];
  /** The roles of the scope, for the rows and the invite. */
  readonly roles: readonly RoleChoice[];
  readonly rows: readonly MemberRow[];
  readonly loading: boolean;
  /** The user may change these members (root `owner` or tenant `admin`). */
  readonly editable: boolean;
  /** The last refusal in the app's words, until the next action. */
  readonly error: string | null;
}

/** The Members tab's controller (decision 318). */
export interface MembersController extends Controller<MembersSnapshot> {
  readonly setScope: (scope: MembersScope) => void;
  readonly reload: () => Promise<void>;
  /** Invites `email` with `role`; true when the backend took it. */
  readonly invite: (email: string, role: string) => Promise<boolean>;
  readonly setRole: (userId: string, role: string) => Promise<void>;
  readonly remove: (userId: string) => Promise<void>;
}

const WORKSPACE_ROLES = ["viewer", "editor", "owner"] as const;
const TENANT_ROLES = ["member", "admin"] as const;

/** The label of a workspace or tenant role. */
export function memberRoleLabel(strings: ShellStrings, role: string): string {
  if (role === "admin") return strings.roleAdmin;
  if (role === "member") return strings.roleMember;
  return roleLabel(strings, role === "owner" ? "owner" : role === "editor" ? "editor" : "viewer");
}

/** A refused member call in the app's words (decision 318). */
export function memberRefusalText(strings: ShellStrings, result: ToolResult): string {
  const code = refusalOfResult(result)?.code;
  if (code === "lastOwner") return strings.membersLastOwner;
  if (code === "lastAdmin") return strings.membersLastAdmin;
  if (code === "notAllowed") return strings.membersNotAllowed;
  return fill(strings.membersFailed, { reason: resultText(strings, result) ?? "" });
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/** The `members` of a `workspace.members.list` result. */
function membersOf(result: ToolResult): readonly JsonObject[] {
  const content = result.structuredContent;
  if (!isPlainObject(content) || !Array.isArray(content["members"])) return [];
  return (content["members"] as unknown[]).filter(isPlainObject) as JsonObject[];
}

/**
 * The Members tab of Manage workspaces (decision 318) over `root`: the scope (Workspace, and Tenant
 * for a tenant `admin`), the rows of `workspace.members.list`, reloaded on start, after each write
 * and on a workspace or tenant switch; the writes are registry calls with caller `ui`, a refusal
 * kept as `error` until the next action.
 */
export function createMembersController(
  registry: CommandRegistry,
  root: WorkspacesStore,
  strings: ShellStrings,
): MembersController {
  let loads = 0;
  const tenantAdmin = (state: WorkspacesState) =>
    state.tenants.find((t) => t.id === state.activeTenant)?.role === "admin";
  const editableIn = (scope: MembersScope, state: WorkspacesState) => {
    if (tenantAdmin(state)) return true;
    if (scope === "tenant") return false;
    const role = state.directory.find((e) => e.id === state.active)?.role;
    return role === undefined || role === "owner";
  };
  const shape = (
    scope: MembersScope,
    members: readonly JsonObject[],
    rest: Pick<MembersSnapshot, "loading" | "error">,
  ): MembersSnapshot => {
    const state = root.getState();
    const editable = editableIn(scope, state);
    const roles = scope === "tenant" ? TENANT_ROLES : WORKSPACE_ROLES;
    return {
      scope,
      scopes: tenantAdmin(state)
        ? [
            { value: "workspace", label: strings.membersScopeWorkspace },
            { value: "tenant", label: strings.membersScopeTenant },
          ]
        : [],
      roles: roles.map((role) => ({ value: role, label: memberRoleLabel(strings, role) })),
      rows: members.map((member) => {
        const id = text(member["id"]) ?? "";
        const inherited = member["inherited"] === true;
        return {
          id,
          name: text(member["name"]) ?? id,
          email: text(member["email"]),
          role: text(member["role"]) ?? "",
          you: id === state.me.id,
          lockedReason: inherited
            ? strings.memberInherited
            : editable
              ? null
              : strings.memberReadOnly,
        };
      }),
      editable,
      ...rest,
    };
  };
  let members: readonly JsonObject[] = [];
  const { controller, state } = createController<MembersSnapshot>(
    shape("workspace", [], { loading: true, error: null }),
    () => {
      void reload();
      return watch(
        root,
        (s) => `${s.activeTenant}\n${s.active}`,
        () => {
          members = [];
          const current = state.get();
          if (current.scope === "tenant" && !tenantAdmin(root.getState())) {
            state.set(shape("workspace", [], { loading: true, error: null }));
          }
          void reload();
        },
      );
    },
  );

  const reload = async (error: string | null = null): Promise<void> => {
    const load = ++loads;
    const { scope } = state.get();
    state.set(shape(scope, members, { loading: true, error }));
    const result = await registry.callTool("workspace.members.list", { scope }, "ui");
    if (load !== loads) return;
    members = result.isError ? [] : membersOf(result);
    state.set(
      shape(scope, members, {
        loading: false,
        error: error ?? (result.isError ? memberRefusalText(strings, result) : null),
      }),
    );
  };

  const write = async (tool: string, args: JsonObject): Promise<boolean> => {
    const { scope } = state.get();
    const result = await registry.callTool(tool, { scope, ...args }, "ui");
    await reload(result.isError ? memberRefusalText(strings, result) : null);
    return !result.isError;
  };

  return {
    ...controller,
    setScope: (scope) => {
      if (scope === state.get().scope) return;
      members = [];
      state.set(shape(scope, [], { loading: true, error: null }));
      void reload();
    },
    reload: () => reload(),
    invite: (email, role) => write("workspace.members.invite", { email: email.trim(), role }),
    setRole: async (userId, role) => {
      await write("workspace.members.setRole", { userId, role });
    },
    remove: async (userId) => {
      await write("workspace.members.remove", { userId });
    },
  };
}
