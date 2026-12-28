<script lang="ts">
  /**
   * "Manage workspaces…" (spec 05-shell §1.2, decision 108), as the React shell's
   * `ManageWorkspacesDialog`: one row per workspace (`data-workspace-row`) to open, rename and
   * delete it, and "New workspace…". Delete asks first and is disabled with the tool's reason on
   * the last workspace. The dialog stays open on a rename or delete; opening or creating a
   * workspace closes it. The title form replaces "New workspace…" while open and takes focus (also
   * when opened with `create`); Cancel brings the button back with focus. State and calls:
   * dialogs.svelte.ts `useManageWorkspaces`. With more than one tenant the tenant picker heads it
   * (decision 317); while member writes are offered the tabs Workspaces and Members split it,
   * Members drawing `MembersPanel` (decision 318).
   */
  import { tick } from "svelte";
  import { cn } from "@/lib/cn";
  import { dialogTab, dialogTabActive, dialogTabList, fieldInput, rootTypeSelect, workspaceActiveBadge, workspaceRow, workspaceRowDelete, workspaceRowName, workspaceRowRename } from "@/shell-common/classes";
  import { fill } from "@/shell-common/strings";
  import { membersOffered } from "@/shell-common/tenancy";
  import { rootTypeChoices, type WorkspaceRow } from "@/shell-common/workspaces";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue } from "@/shell-common/inputEvents";
  import { useManageWorkspaces } from "./dialogs.svelte";
  import { currentOf, watch } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import Icon from "./Icon.svelte";
  import MembersPanel from "./MembersPanel.svelte";
  import ModalDialog from "./ModalDialog.svelte";
  import TenantPicker from "./TenantPicker.svelte";

  let {
    shell,
    create = false,
    onclose,
  }: { shell: SvelteShell; create?: boolean; onclose?: () => void } = $props();
  const { strings } = shell.context.config;
  const close = () => onclose?.();
  const manage = useManageWorkspaces(shell, create, close);
  const rootTypes = rootTypeChoices(shell.workspaces, strings);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const TABS = ["workspaces", "members"] as const;
  let tab: (typeof TABS)[number] = $state("workspaces");
  const { registry } = shell.context;
  const offered = currentOf(
    () => membersOffered(registry),
    (changed) => {
      const offTools = registry.onListChanged(changed);
      const offRoot = shell.workspaces?.root.subscribe(changed);
      return () => {
        offTools();
        offRoot?.();
      };
    },
  );
  const withMembers = $derived(offered.current);
  const members = $derived(withMembers && tab === "members");
  let titleInput: HTMLInputElement | undefined = $state();
  let newButton: HTMLButtonElement | undefined = $state();
  let renameInput: HTMLInputElement | undefined = $state();
  const focusTitle = () => (create ? titleInput : null);
  let refocusNew = false;
  watch(
    () => manage.creating,
    async (now) => {
      await tick();
      if (now) titleInput?.focus();
      else if (refocusNew) newButton?.focus();
      refocusNew = false;
    },
  );
  watch(
    () => manage.editing?.id,
    async (id) => {
      if (id === undefined) return;
      await tick();
      renameInput?.focus();
    },
  );
  const cancelCreate = () => {
    refocusNew = true;
    manage.newTitle = "";
    manage.creating = false;
  };
  const setRenameTitle = (row: WorkspaceRow, event: Event) => {
    manage.editing = { id: row.id, title: inputValue(event) };
  };
  const setNewTitle = (event: Event) => {
    manage.newTitle = inputValue(event);
  };
  const onRenameKey = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      manage.saveRename();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      manage.cancelRename();
    }
  };
  const submitCreate = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    event.preventDefault();
    manage.submitCreate(event.currentTarget);
  };
</script>

<ModalDialog
  labelledBy={titleId}
  initialFocus={focusTitle}
  panelClass="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
  ondismiss={close}
>
  <div class="flex items-center justify-between gap-2">
    <h2 id={titleId} class="text-lg font-semibold text-foreground">
      {strings.manageWorkspacesTitle}
    </h2>
    {#if !manage.creating && !members}
      <button
        bind:this={newButton}
        type="button"
        class={textButton("secondary", "inline-flex shrink-0 items-center gap-1.5")}
        onclick={() => {
          manage.creating = true;
        }}
      >
        <Icon icon={{ name: "plus" }} resolver={shell.iconResolver} iconClass="h-4 w-4" />
        {strings.newWorkspace}
      </button>
    {/if}
  </div>
  <TenantPicker {shell} />
  {#if withMembers}
    <div role="tablist" class={dialogTabList}>
      {#each TABS as key (key)}
        <button
          type="button"
          role="tab"
          id={`${uid}-${key}`}
          data-workspaces-tab={key}
          aria-selected={tab === key ? "true" : "false"}
          aria-controls={`${uid}-panel`}
          class={cn(dialogTab, tab === key && dialogTabActive)}
          onclick={() => {
            tab = key;
          }}
        >
          {key === "workspaces" ? strings.workspacesTab : strings.membersTab}
        </button>
      {/each}
    </div>
  {/if}
  {#if members && shell.workspaces}
    <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-members`}>
      <MembersPanel {shell} root={shell.workspaces.root} />
    </div>
  {/if}
  {#if manage.creating && !members}
    <form class="flex gap-2" onsubmit={submitCreate}>
      <input
        bind:this={titleInput}
        type="text"
        class={fieldInput}
        aria-label={strings.newWorkspacePlaceholder}
        placeholder={strings.newWorkspacePlaceholder}
        value={manage.newTitle}
        oninput={setNewTitle}
      />
      {#if rootTypes}
        <select
          name="rootType"
          data-new-workspace-root-type=""
          class={rootTypeSelect}
          aria-label={strings.newWorkspaceRootType}
        >
          {#each rootTypes.options as type (type.value)}
            <option value={type.value} selected={type.value === rootTypes.value}>
              {type.label}
            </option>
          {/each}
        </select>
      {/if}
      <button type="submit" class={textButton("primary")}>{strings.addWorkspace}</button>
      <button type="button" class={textButton("ghost")} onclick={cancelCreate}>
        {strings.cancel}
      </button>
    </form>
  {/if}
  <ul class={cn("flex max-h-80 flex-col gap-2 overflow-y-auto", members && "hidden")}>
    {#each manage.rows as row (row.id)}
      <li data-workspace-row={row.id} class={workspaceRow}>
        <div class="flex min-w-0 flex-1 items-center gap-2">
          {#if manage.editing?.id === row.id}
            <input
              bind:this={renameInput}
              type="text"
              class={fieldInput}
              aria-label={strings.rename}
              value={manage.editing.title}
              oninput={(event) => setRenameTitle(row, event)}
              onblur={() => manage.saveRename()}
              onkeydown={onRenameKey}
            />
          {:else}
            <button type="button" class={workspaceRowName} onclick={() => manage.open(row)}>
              {row.title}
            </button>
          {/if}
          {#if row.active}
            <span class={workspaceActiveBadge}>{strings.activeWorkspaceBadge}</span>
          {/if}
          {#if row.pending}
            <span class="text-xs text-muted-foreground">{strings.workspacePending}</span>
          {/if}
        </div>
        <div class="flex shrink-0 items-center gap-1">
          {#if manage.editing?.id !== row.id}
            <button
              type="button"
              class={textButton("ghost", workspaceRowRename)}
              onclick={() => manage.startRename(row)}
            >
              {strings.rename}
            </button>
          {/if}
          <button
            type="button"
            aria-label={strings.deleteWorkspace}
            disabled={row.deleteReason !== null}
            title={row.deleteReason ?? strings.deleteWorkspace}
            aria-description={row.deleteReason ?? undefined}
            class={textButton("ghost", workspaceRowDelete)}
            onclick={() => {
              manage.pendingDelete = { id: row.id, title: row.title };
            }}
          >
            <Icon icon={{ name: "trash-2" }} resolver={shell.iconResolver} iconClass="h-4 w-4" />
          </button>
        </div>
      </li>
    {/each}
  </ul>
  <div class="flex justify-end pt-2">
    <button type="button" class={textButton()} onclick={close}>{strings.close}</button>
  </div>
  {#if manage.pendingDelete}
    <ConfirmDialog
      destructive
      title={strings.deleteWorkspace}
      message={fill(strings.deleteWorkspaceConfirm, { title: manage.pendingDelete.title })}
      confirmLabel={strings.deleteWorkspace}
      cancelLabel={strings.cancel}
      oncancel={() => {
        manage.pendingDelete = null;
      }}
      onconfirm={() => manage.confirmDelete()}
    />
  {/if}
</ModalDialog>
