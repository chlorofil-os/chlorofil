<script lang="ts">
  /**
   * The Members tab of Manage workspaces (spec 05-shell §1.3, decision 318), as the React shell's
   * `MembersPanel`: shell-common's `createMembersController`, started while mounted, drawn as the
   * scope select (tenant admins), one row per member (name, "You", email, role select, Remove),
   * the inline refusal and the invite form.
   */
  import { onMount } from "svelte";
  import { controllerStart, controllerState } from "@/bindings/svelte";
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
  import { createMembersController, type MembersScope, pickRole } from "@/shell-common/tenancy";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue } from "@/shell-common/inputEvents";
  import type { SvelteShell } from "./shell";

  let { shell, root }: { shell: SvelteShell; root: WorkspacesStore } = $props();
  const { registry, config } = shell.context;
  const { strings } = config;
  const controller = createMembersController(registry, root, strings);
  onMount(() => controllerStart(controller));
  const snapshot = controllerState(controller);
  const view = $derived(snapshot.current);
  let email = $state("");
  let role: string | null = $state(null);
  const inviteRole = $derived(
    role !== null && view.roles.some((r) => r.value === role) ? role : view.roles[0]?.value,
  );
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!email.trim() || !inviteRole) return;
    void controller.invite(email, inviteRole).then((done) => {
      if (done) email = "";
    });
  };
</script>

<div data-members-panel={view.scope} class="flex flex-col gap-3">
  {#if view.scopes.length > 0}
    <label class="flex items-center gap-2 text-sm text-muted-foreground">
      {strings.membersScope}
      <select
        data-member-scope=""
        class={tenantPickerSelect}
        value={view.scope}
        onchange={(event) => controller.setScope(inputValue(event) as MembersScope)}
      >
        {#each view.scopes as scope (scope.value)}
          <option value={scope.value}>{scope.label}</option>
        {/each}
      </select>
    </label>
  {/if}
  {#if view.error}
    <p role="alert" data-member-error="" class={memberError}>{view.error}</p>
  {/if}
  <ul class="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-busy={view.loading}>
    {#if view.rows.length === 0}
      <li class="text-sm text-muted-foreground">
        {view.loading ? strings.membersLoading : strings.membersEmpty}
      </li>
    {/if}
    {#each view.rows as row (row.id)}
      <li data-member-row={row.id} class={workspaceRow}>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="flex min-w-0 items-center gap-2">
            <span class="min-w-0 truncate font-medium text-foreground">{row.name}</span>
            {#if row.you}
              <span class={workspaceActiveBadge}>{strings.membersYou}</span>
            {/if}
          </span>
          {#if row.email}
            <span class={memberEmail}>{row.email}</span>
          {/if}
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <select
            data-member-role=""
            aria-label={fill(strings.memberRoleOf, { name: row.name })}
            class={memberRoleSelect}
            value={row.role}
            disabled={row.lockedReason !== null}
            title={row.lockedReason ?? undefined}
            onchange={(event) => void pickRole(controller, row.id, event.currentTarget)}
          >
            {#each view.roles as r (r.value)}
              <option value={r.value}>{r.label}</option>
            {/each}
          </select>
          <button
            type="button"
            data-member-remove=""
            aria-label={fill(strings.memberRemoveOf, { name: row.name })}
            title={row.lockedReason ?? strings.memberRemove}
            aria-disabled={row.lockedReason === null ? undefined : "true"}
            aria-description={row.lockedReason ?? undefined}
            class={textButton("ghost", "h-8 px-2 text-xs")}
            onclick={() => {
              if (row.lockedReason === null) void controller.remove(row.id);
            }}
          >
            {strings.memberRemove}
          </button>
        </div>
      </li>
    {/each}
  </ul>
  {#if view.editable}
    <form data-member-invite="" class="flex gap-2" onsubmit={submit}>
      <input
        type="email"
        class={cn(fieldInput, "min-w-0 flex-1")}
        aria-label={strings.memberInviteEmail}
        placeholder={strings.memberInviteEmail}
        value={email}
        oninput={(event) => {
          email = inputValue(event);
        }}
      />
      <select
        aria-label={strings.memberInviteRole}
        class={memberRoleSelect}
        value={inviteRole ?? ""}
        onchange={(event) => {
          role = inputValue(event);
        }}
      >
        {#each view.roles as r (r.value)}
          <option value={r.value}>{r.label}</option>
        {/each}
      </select>
      <button type="submit" class={textButton("primary")}>{strings.memberInvite}</button>
    </form>
  {/if}
</div>
