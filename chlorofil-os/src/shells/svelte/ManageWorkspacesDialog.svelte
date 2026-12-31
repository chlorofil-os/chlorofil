<script lang="ts">
  /**
   * "Manage workspaces…" (spec 05-shell §1.2): the tenant picker, the tabs Workspaces and Members,
   * and one row per workspace. The title form replaces "New workspace…" while open and takes focus;
   * Cancel brings the button back with focus.
   */
  import { onMount, tick } from "svelte";
  import { controllerStart, controllerState } from "@/bindings/svelte";
  import { cn } from "@/lib/cn";
  import {
    dialogTab,
    dialogTabActive,
    dialogTabList,
    fieldInput,
    rootTypeSelect,
    workspaceActiveBadge,
    workspaceRow,
    workspaceRowDelete,
    workspaceRowName,
    workspaceRowRename,
  } from "@/shell-common/classes";
  import { fill } from "@/shell-common/strings";
  import {
    createManageWorkspacesController,
    MANAGE_TABS,
  } from "@/shell-common/manageWorkspacesController";
  import { newWorkspaceArgs, rootTypeChoices } from "@/shell-common/workspaces";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue } from "@/shell-common/inputEvents";
  import { watch } from "./reactive.svelte";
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
  const manage = createManageWorkspacesController(shell.context, {
    workspaces: shell.workspaces,
    create,
    close,
  });
  onMount(() => controllerStart(manage));
  const snapshot = controllerState(manage);
  const view = $derived(snapshot.current);
  const rootTypes = rootTypeChoices(shell.workspaces, strings);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  let titleInput: HTMLInputElement | undefined = $state();
  let newButton: HTMLButtonElement | undefined = $state();
  let renameInput: HTMLInputElement | undefined = $state();
  const focusTitle = () => (create ? titleInput : null);
  let refocusNew = false;
  watch(
    () => view.creating,
    async (now) => {
      await tick();
      if (now) titleInput?.focus();
      else if (refocusNew) newButton?.focus();
      refocusNew = false;
    },
  );
  watch(
    () => view.editing?.id,
    async (id) => {
      if (id === undefined) return;
      await tick();
      renameInput?.focus();
    },
  );
  const cancelCreate = () => {
    refocusNew = true;
    manage.cancelCreate();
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
    manage.submitCreate(newWorkspaceArgs(view.newTitle, event.currentTarget));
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
    {#if !view.creating && !view.onMembers && view.manages}
      <button
        bind:this={newButton}
        type="button"
        class={textButton("secondary", "inline-flex shrink-0 items-center gap-1.5")}
        onclick={manage.startCreate}
      >
        <Icon icon={{ name: "plus" }} resolver={shell.iconResolver} iconClass="h-4 w-4" />
        {strings.newWorkspace}
      </button>
    {/if}
  </div>
  <TenantPicker {shell} />
  {#if view.tabs}
    <div role="tablist" class={dialogTabList}>
      {#each MANAGE_TABS as key (key)}
        <button
          type="button"
          role="tab"
          id={`${uid}-${key}`}
          data-workspaces-tab={key}
          aria-selected={view.tab === key ? "true" : "false"}
          aria-controls={`${uid}-panel`}
          class={cn(dialogTab, view.tab === key && dialogTabActive)}
          onclick={() => manage.selectTab(key)}
        >
          {key === "workspaces" ? strings.workspacesTab : strings.membersTab}
        </button>
      {/each}
    </div>
  {/if}
  {#if view.onMembers && shell.workspaces}
    <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-members`}>
      <MembersPanel {shell} root={shell.workspaces.root} />
    </div>
  {/if}
  {#if view.creating && !view.onMembers}
    <form class="flex gap-2" onsubmit={submitCreate}>
      <input
        bind:this={titleInput}
        type="text"
        class={fieldInput}
        aria-label={strings.newWorkspacePlaceholder}
        placeholder={strings.newWorkspacePlaceholder}
        value={view.newTitle}
        oninput={(event) => manage.setNewTitle(inputValue(event))}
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
  <ul class={cn("flex max-h-80 flex-col gap-2 overflow-y-auto", view.onMembers && "hidden")}>
    {#each view.rows as row (row.id)}
      <li data-workspace-row={row.id} class={workspaceRow}>
        <div class="flex min-w-0 flex-1 items-center gap-2">
          {#if view.editing?.id === row.id}
            <input
              bind:this={renameInput}
              type="text"
              class={fieldInput}
              aria-label={strings.rename}
              value={view.editing.title}
              oninput={(event) => manage.setRename(inputValue(event))}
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
          {#if view.editing?.id !== row.id && view.manages}
            <button
              type="button"
              class={textButton("ghost", workspaceRowRename)}
              onclick={() => manage.startRename(row)}
            >
              {strings.rename}
            </button>
          {/if}
          {#if view.manages}
            <button
              type="button"
              aria-label={strings.deleteWorkspace}
              disabled={row.deleteReason !== null}
              title={row.deleteReason ?? strings.deleteWorkspace}
              aria-description={row.deleteReason ?? undefined}
              class={textButton("ghost", workspaceRowDelete)}
              onclick={() => manage.askDelete(row)}
            >
              <Icon icon={{ name: "trash-2" }} resolver={shell.iconResolver} iconClass="h-4 w-4" />
            </button>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
  <div class="flex justify-end pt-2">
    <button type="button" class={textButton()} onclick={close}>{strings.close}</button>
  </div>
  {#if view.pendingDelete}
    <ConfirmDialog
      destructive
      title={strings.deleteWorkspace}
      message={fill(strings.deleteWorkspaceConfirm, { title: view.pendingDelete.title })}
      confirmLabel={strings.deleteWorkspace}
      cancelLabel={strings.cancel}
      oncancel={manage.cancelDelete}
      onconfirm={() => manage.confirmDelete()}
    />
  {/if}
</ModalDialog>
