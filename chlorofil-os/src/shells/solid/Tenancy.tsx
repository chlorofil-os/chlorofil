/**
 * Tenants and members (spec 05-shell §1.3, decisions 317–319), as the React shell's `Tenancy`:
 * the tenant picker, the Members tab of Manage workspaces over shell-common's
 * `createMembersController`, and the empty state of a tenant without workspaces.
 *
 * @jsxImportSource solid-js
 */
import {
  createMemo,
  createSignal,
  createUniqueId,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { useControllerSnapshot } from "@/bindings/solid";
import type { WorkspacesStore } from "@/core";
import { cn } from "@/lib/cn";
import {
  fieldInput,
  memberEmail,
  memberError,
  memberRoleSelect,
  tenantPickerSelect,
  workspaceActiveBadge,
  workspaceRow,
} from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import {
  createMembersController,
  createWorkspace,
  emptyTenantView,
  type MembersScope,
  pickTenant,
  type RoleChoice,
  tenantChoices,
} from "@/shell-common/tenancy";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";
import { useWorkspacesState } from "./workspaceMenu";
import { ModalDialog } from "./ModalDialog";

/** The options of a role select, the one of `value` selected. */
function RoleOptions(props: { roles: readonly RoleChoice[]; value: string }): JSX.Element {
  return (
    <For each={props.roles}>
      {(r) => (
        <option value={r.value} selected={r.value === props.value}>
          {r.label}
        </option>
      )}
    </For>
  );
}

/** The tenant picker (decision 317): a choice opens that tenant; nothing with one tenant. */
export function TenantPicker(props: { shell: SolidShell }): JSX.Element {
  const { registry, config } = props.shell.context;
  const state = useWorkspacesState(props.shell);
  const tenants = createMemo(() => {
    const now = state();
    return now ? tenantChoices(now) : null;
  });
  return (
    <Show when={tenants()}>
      {(list) => (
        <label class="flex items-center gap-2 text-sm text-muted-foreground">
          {config.strings.tenantPicker}
          <select
            data-tenant-picker=""
            class={tenantPickerSelect}
            value={list().find((t) => t.checked)?.id ?? ""}
            on:change={(event) =>
              void pickTenant(registry, props.shell.workspaces?.root, event.currentTarget)
            }
          >
            <For each={list()}>
              {(tenant) => (
                <option value={tenant.id} selected={tenant.checked}>
                  {tenant.label}
                </option>
              )}
            </For>
          </select>
        </label>
      )}
    </Show>
  );
}

/**
 * The Members tab (decision 318): the scope select (tenant admins), one row per member (name,
 * "You", email, role select, Remove), the inline refusal and the invite form.
 */
export function MembersPanel(props: { shell: SolidShell; root: WorkspacesStore }): JSX.Element {
  const { registry, config } = props.shell.context;
  const { strings } = config;
  const controller = createMembersController(registry, props.root, strings);
  onMount(() => {
    onCleanup(controller.start());
  });
  const view = useControllerSnapshot(controller);
  const [email, setEmail] = createSignal("");
  const [role, setRole] = createSignal<string | null>(null);
  const inviteRole = () => {
    const picked = role();
    return picked !== null && view().roles.some((r) => r.value === picked)
      ? picked
      : view().roles[0]?.value;
  };
  const submit = (event: Event) => {
    event.preventDefault();
    const chosen = inviteRole();
    if (!email().trim() || !chosen) return;
    void controller.invite(email(), chosen).then((done) => {
      if (done) setEmail("");
    });
  };
  return (
    <div data-members-panel={view().scope} class="flex flex-col gap-3">
      <Show when={view().scopes.length > 0}>
        <label class="flex items-center gap-2 text-sm text-muted-foreground">
          {strings.membersScope}
          <select
            data-member-scope=""
            class={tenantPickerSelect}
            value={view().scope}
            on:change={(event) => {
              controller.setScope(inputValue(event) as MembersScope);
            }}
          >
            <RoleOptions roles={view().scopes} value={view().scope} />
          </select>
        </label>
      </Show>
      <Show when={view().error}>
        {(error) => (
          <p role="alert" data-member-error="" class={memberError}>
            {error()}
          </p>
        )}
      </Show>
      <ul class="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-busy={view().loading}>
        <Show when={view().rows.length === 0}>
          <li class="text-sm text-muted-foreground">
            {view().loading ? strings.membersLoading : strings.membersEmpty}
          </li>
        </Show>
        <KeyedFor each={view().rows} by={(row) => row.id}>
          {(row) => (
            <li data-member-row={row().id} class={workspaceRow}>
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="flex min-w-0 items-center gap-2">
                  <span class="min-w-0 truncate font-medium text-foreground">{row().name}</span>
                  <Show when={row().you}>
                    <span class={workspaceActiveBadge}>{strings.membersYou}</span>
                  </Show>
                </span>
                <Show when={row().email}>
                  {(address) => <span class={memberEmail}>{address()}</span>}
                </Show>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <select
                  data-member-role=""
                  aria-label={fill(strings.memberRoleOf, { name: row().name })}
                  class={memberRoleSelect}
                  value={row().role}
                  disabled={row().lockedReason !== null}
                  title={row().lockedReason ?? undefined}
                  on:change={(event) => void controller.setRole(row().id, inputValue(event))}
                >
                  <RoleOptions roles={view().roles} value={row().role} />
                </select>
                <button
                  type="button"
                  data-member-remove=""
                  aria-label={fill(strings.memberRemoveOf, { name: row().name })}
                  title={row().lockedReason ?? strings.memberRemove}
                  aria-disabled={row().lockedReason === null ? undefined : "true"}
                  aria-description={row().lockedReason ?? undefined}
                  class={textButton("ghost", "h-8 px-2 text-xs")}
                  on:click={() => {
                    if (row().lockedReason === null) void controller.remove(row().id);
                  }}
                >
                  {strings.memberRemove}
                </button>
              </div>
            </li>
          )}
        </KeyedFor>
      </ul>
      <Show when={view().editable}>
        <form data-member-invite="" class="flex gap-2" on:submit={submit}>
          <input
            type="email"
            class={cn(fieldInput, "min-w-0 flex-1")}
            aria-label={strings.memberInviteEmail}
            placeholder={strings.memberInviteEmail}
            value={email()}
            on:input={(event) => {
              setEmail(inputValue(event));
            }}
          />
          <select
            aria-label={strings.memberInviteRole}
            class={memberRoleSelect}
            value={inviteRole() ?? ""}
            on:change={(event) => {
              setRole(inputValue(event));
            }}
          >
            <RoleOptions roles={view().roles} value={inviteRole() ?? ""} />
          </select>
          <button type="submit" class={textButton("primary")}>
            {strings.memberInvite}
          </button>
        </form>
      </Show>
    </div>
  );
}

/**
 * The empty state (decision 319): while the active tenant has no workspace, a modal that does
 * not close, with its title and text, the tenant picker and a title field with New workspace
 * (`workspace.directory.create`).
 */
export function EmptyTenantDialog(props: { shell: SolidShell }): JSX.Element {
  const { registry, config } = props.shell.context;
  const state = useWorkspacesState(props.shell);
  const view = createMemo(() => {
    const now = state();
    return now ? emptyTenantView(now, config.strings) : null;
  });
  const titleId = createUniqueId();
  const [title, setTitle] = createSignal("");
  return (
    <Show when={view()}>
      {(shown) => (
        <ModalDialog
          labelledBy={titleId}
          panelClass="flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
          onDismiss={() => undefined}
        >
          <div data-empty-tenant={shown().tenantId} class="flex flex-col gap-4">
            <h2 id={titleId} class="text-lg font-semibold text-foreground">
              {shown().title}
            </h2>
            <p class="text-sm text-muted-foreground">{shown().body}</p>
            <TenantPicker shell={props.shell} />
            <form
              class="flex gap-2"
              on:submit={(event) => {
                event.preventDefault();
                void createWorkspace(registry, title()).then((done) => {
                  if (done) setTitle("");
                });
              }}
            >
              <input
                type="text"
                class={cn(fieldInput, "min-w-0 flex-1")}
                aria-label={config.strings.newWorkspacePlaceholder}
                placeholder={config.strings.newWorkspacePlaceholder}
                value={title()}
                on:input={(event) => {
                  setTitle(inputValue(event));
                }}
              />
              <button type="submit" class={textButton("primary")}>
                {config.strings.newWorkspace}
              </button>
            </form>
          </div>
        </ModalDialog>
      )}
    </Show>
  );
}
