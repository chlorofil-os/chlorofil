import { type FormEvent, useId, useMemo, useState } from "react";
import { useCommandRegistry, useControllerSnapshot, useControllerStart } from "@/bindings/react";
import { Button, Modal } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  buttonBase,
  buttonVariant,
  fieldInput,
  memberEmail,
  memberError,
  memberRoleSelect,
  tenantPickerSelect,
  workspaceActiveBadge,
  workspaceRow,
} from "@/shell-common/classes";
import { fill, type ShellStrings } from "@/shell-common/strings";
import {
  createMembersController,
  createWorkspace,
  emptyTenantView,
  type MembersScope,
  openTenant,
  tenantChoices,
} from "@/shell-common/tenancy";
import { useWorkspacesHandle, useWorkspacesState } from "./useWorkspacesHandle";

/**
 * The tenant picker (spec 05-shell §1.3, decision 317): a `select` of the tenants, the active one
 * chosen, a choice a `workspace.tenant.open` call; nothing with one tenant.
 */
export function TenantPicker({ strings }: { strings: ShellStrings }) {
  const registry = useCommandRegistry();
  const tenants = tenantChoices(useWorkspacesState());
  if (!tenants) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      {strings.tenantPicker}
      <select
        data-tenant-picker=""
        className={tenantPickerSelect}
        value={tenants.find((t) => t.checked)?.id ?? ""}
        onChange={(e) => void openTenant(registry, e.currentTarget.value)}
      >
        {tenants.map((tenant) => (
          <option key={tenant.id} value={tenant.id}>
            {tenant.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The Members tab of Manage workspaces (spec 05-shell §1.3, decision 318): shell-common's
 * `createMembersController` drawn as the scope select (tenant admins), one row per member (name,
 * "You", email, role select, Remove), the inline refusal and the invite form.
 */
export function MembersPanel({ strings }: { strings: ShellStrings }) {
  const registry = useCommandRegistry();
  const { root } = useWorkspacesHandle();
  const controller = useMemo(
    () => createMembersController(registry, root, strings),
    [registry, root, strings],
  );
  useControllerStart(controller);
  const view = useControllerSnapshot(controller);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string | null>(null);
  const inviteRole = role && view.roles.some((r) => r.value === role) ? role : view.roles[0]?.value;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim() || !inviteRole) return;
    void controller.invite(email, inviteRole).then((done) => {
      if (done) setEmail("");
    });
  };
  return (
    <div data-members-panel={view.scope} className="flex flex-col gap-3">
      {view.scopes.length > 0 ? (
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {strings.membersScope}
          <select
            data-member-scope=""
            className={tenantPickerSelect}
            value={view.scope}
            onChange={(e) => controller.setScope(e.currentTarget.value as MembersScope)}
          >
            {view.scopes.map((scope) => (
              <option key={scope.value} value={scope.value}>
                {scope.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {view.error ? (
        <p role="alert" data-member-error="" className={memberError}>
          {view.error}
        </p>
      ) : null}
      <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-busy={view.loading}>
        {view.rows.length === 0 ? (
          <li className="text-sm text-muted-foreground">
            {view.loading ? strings.membersLoading : strings.membersEmpty}
          </li>
        ) : null}
        {view.rows.map((row) => (
          <li key={row.id} data-member-row={row.id} className={workspaceRow}>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate font-medium text-foreground">{row.name}</span>
                {row.you ? (
                  <span className={workspaceActiveBadge}>{strings.membersYou}</span>
                ) : null}
              </span>
              {row.email ? <span className={memberEmail}>{row.email}</span> : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <select
                data-member-role=""
                aria-label={fill(strings.memberRoleOf, { name: row.name })}
                className={memberRoleSelect}
                value={row.role}
                disabled={row.lockedReason !== null}
                {...(row.lockedReason === null ? {} : { title: row.lockedReason })}
                onChange={(e) => void controller.setRole(row.id, e.currentTarget.value)}
              >
                {view.roles.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-member-remove=""
                aria-label={fill(strings.memberRemoveOf, { name: row.name })}
                title={row.lockedReason ?? strings.memberRemove}
                aria-disabled={row.lockedReason === null ? undefined : "true"}
                {...(row.lockedReason === null ? {} : { "aria-description": row.lockedReason })}
                className={cn(buttonBase, buttonVariant.ghost, "h-8 px-2 text-xs")}
                onClick={() => {
                  if (row.lockedReason === null) void controller.remove(row.id);
                }}
              >
                {strings.memberRemove}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {view.editable ? (
        <form data-member-invite="" onSubmit={submit} className="flex gap-2">
          <input
            type="email"
            className={cn(fieldInput, "min-w-0 flex-1")}
            aria-label={strings.memberInviteEmail}
            placeholder={strings.memberInviteEmail}
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
          />
          <select
            aria-label={strings.memberInviteRole}
            className={memberRoleSelect}
            value={inviteRole ?? ""}
            onChange={(e) => setRole(e.currentTarget.value)}
          >
            {view.roles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <Button type="submit" variant="primary">
            {strings.memberInvite}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

/**
 * The empty state (spec 05-shell §1.3, decision 319): while the active tenant has no workspace, a
 * modal dialog that does not close, with its title and text, the tenant picker (more than one
 * tenant) and a title field with New workspace (`workspace.directory.create`).
 */
export function EmptyTenantDialog({ strings }: { strings: ShellStrings }) {
  const registry = useCommandRegistry();
  const titleId = useId();
  const [title, setTitle] = useState("");
  const view = emptyTenantView(useWorkspacesState(), strings);
  if (!view) return null;
  return (
    <Modal
      open
      labelledBy={titleId}
      className="flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
      onDismiss={() => undefined}
    >
      <div data-empty-tenant={view.tenantId} className="flex flex-col gap-4">
        <h2 id={titleId} className="text-lg font-semibold text-foreground">
          {view.title}
        </h2>
        <p className="text-sm text-muted-foreground">{view.body}</p>
        <TenantPicker strings={strings} />
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void createWorkspace(registry, title).then((done) => {
              if (done) setTitle("");
            });
          }}
        >
          <input
            type="text"
            className={cn(fieldInput, "min-w-0 flex-1")}
            aria-label={strings.newWorkspacePlaceholder}
            placeholder={strings.newWorkspacePlaceholder}
            value={title}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
          <Button type="submit" variant="primary">
            {strings.newWorkspace}
          </Button>
        </form>
      </div>
    </Modal>
  );
}
