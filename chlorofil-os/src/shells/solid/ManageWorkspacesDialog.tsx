/**
 * "Manage workspaces…" (spec 05-shell §1.2): the tenant picker, the tabs Workspaces and Members,
 * and one row per workspace. The title form replaces "New workspace…" while open and takes focus;
 * Cancel brings the button back with focus.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Show } from "solid-js";
import { useControllerSnapshot, useControllerStart } from "@/bindings/solid";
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
import { KeyedFor } from "./dom";
import { watch } from "./reactive";
import type { SolidShell } from "./shell";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";
import { MembersPanel, TenantPicker } from "./Tenancy";

export function ManageWorkspacesDialog(props: {
  shell: SolidShell;
  create?: boolean | undefined;
  onClose: () => void;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const close = () => {
    props.onClose();
  };
  const create = props.create ?? false;
  const manage = createManageWorkspacesController(shell.context, {
    workspaces: shell.workspaces,
    create,
    close,
  });
  useControllerStart(manage);
  const view = useControllerSnapshot(manage);
  const rootTypes = rootTypeChoices(shell.workspaces, strings);
  const titleId = createUniqueId();
  const tabsId = createUniqueId();
  let titleInput: HTMLInputElement | undefined;
  let newButton: HTMLButtonElement | undefined;
  let renameInput: HTMLInputElement | undefined;
  let refocusNew = false;
  watch(
    () => view().creating,
    (now) => {
      if (now) titleInput?.focus();
      else if (refocusNew) newButton?.focus();
      refocusNew = false;
    },
  );
  watch(
    () => view().editing?.id,
    (id) => {
      if (id !== undefined) renameInput?.focus();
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
  return (
    <ModalDialog
      labelledBy={titleId}
      initialFocus={() => (create ? titleInput : null)}
      panelClass="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
      onDismiss={close}
    >
      <div class="flex items-center justify-between gap-2">
        <h2 id={titleId} class="text-lg font-semibold text-foreground">
          {strings.manageWorkspacesTitle}
        </h2>
        <Show when={!view().creating && !view().onMembers && view().manages}>
          <button
            ref={newButton}
            type="button"
            class={textButton("secondary", "inline-flex shrink-0 items-center gap-1.5")}
            on:click={() => {
              manage.startCreate();
            }}
          >
            <Icon icon={{ name: "plus" }} resolver={shell.iconResolver} iconClass="h-4 w-4" />
            {strings.newWorkspace}
          </button>
        </Show>
      </div>

      <TenantPicker shell={shell} />

      <Show when={view().tabs}>
        <div role="tablist" class={dialogTabList}>
          <For each={MANAGE_TABS}>
            {(key) => (
              <button
                type="button"
                role="tab"
                id={`${tabsId}-${key}`}
                data-workspaces-tab={key}
                aria-selected={view().tab === key}
                aria-controls={`${tabsId}-panel`}
                class={cn(dialogTab, view().tab === key && dialogTabActive)}
                on:click={() => {
                  manage.selectTab(key);
                }}
              >
                {key === "workspaces" ? strings.workspacesTab : strings.membersTab}
              </button>
            )}
          </For>
        </div>
      </Show>

      <Show when={view().onMembers ? shell.workspaces : null}>
        {(workspaces) => (
          <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-members`}>
            <MembersPanel shell={shell} root={workspaces().root} />
          </div>
        )}
      </Show>

      <Show when={view().creating && !view().onMembers}>
        <form
          class="flex gap-2"
          on:submit={(event) => {
            event.preventDefault();
            manage.submitCreate(newWorkspaceArgs(view().newTitle, event.currentTarget));
          }}
        >
          <input
            ref={titleInput}
            type="text"
            class={fieldInput}
            aria-label={strings.newWorkspacePlaceholder}
            placeholder={strings.newWorkspacePlaceholder}
            value={view().newTitle}
            on:input={(event) => {
              manage.setNewTitle(inputValue(event));
            }}
          />
          <Show when={rootTypes}>
            {(types) => (
              <select
                name="rootType"
                data-new-workspace-root-type=""
                class={rootTypeSelect}
                aria-label={strings.newWorkspaceRootType}
              >
                <For each={types().options}>
                  {(type) => (
                    <option value={type.value} selected={type.value === types().value}>
                      {type.label}
                    </option>
                  )}
                </For>
              </select>
            )}
          </Show>
          <button type="submit" class={textButton("primary")}>
            {strings.addWorkspace}
          </button>
          <button type="button" class={textButton("ghost")} on:click={cancelCreate}>
            {strings.cancel}
          </button>
        </form>
      </Show>

      <ul class={cn("flex max-h-80 flex-col gap-2 overflow-y-auto", view().onMembers && "hidden")}>
        <KeyedFor each={view().rows} by={(row) => row.id}>
          {(row) => (
            <li data-workspace-row={row().id} class={workspaceRow}>
              <div class="flex min-w-0 flex-1 items-center gap-2">
                <Show
                  when={view().editing?.id === row().id ? view().editing : null}
                  fallback={
                    <button
                      type="button"
                      class={workspaceRowName}
                      on:click={() => {
                        manage.open(row());
                      }}
                    >
                      {row().title}
                    </button>
                  }
                >
                  {(editing) => (
                    <input
                      ref={renameInput}
                      type="text"
                      class={fieldInput}
                      aria-label={strings.rename}
                      value={editing().title}
                      on:input={(event) => {
                        manage.setRename(inputValue(event));
                      }}
                      on:blur={() => {
                        manage.saveRename();
                      }}
                      on:keydown={onRenameKey}
                    />
                  )}
                </Show>
                <Show when={row().active}>
                  <span class={workspaceActiveBadge}>{strings.activeWorkspaceBadge}</span>
                </Show>
                <Show when={row().pending}>
                  <span class="text-xs text-muted-foreground">{strings.workspacePending}</span>
                </Show>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <Show when={view().editing?.id !== row().id && view().manages}>
                  <button
                    type="button"
                    class={textButton("ghost", workspaceRowRename)}
                    on:click={() => {
                      manage.startRename(row());
                    }}
                  >
                    {strings.rename}
                  </button>
                </Show>
                <Show when={view().manages}>
                  <button
                    type="button"
                    aria-label={strings.deleteWorkspace}
                    disabled={row().deleteReason !== null}
                    title={row().deleteReason ?? strings.deleteWorkspace}
                    aria-description={row().deleteReason ?? undefined}
                    class={textButton("ghost", workspaceRowDelete)}
                    on:click={() => {
                      manage.askDelete(row());
                    }}
                  >
                    <Icon
                      icon={{ name: "trash-2" }}
                      resolver={shell.iconResolver}
                      iconClass="h-4 w-4"
                    />
                  </button>
                </Show>
              </div>
            </li>
          )}
        </KeyedFor>
      </ul>

      <div class="flex justify-end pt-2">
        <button type="button" class={textButton()} on:click={close}>
          {strings.close}
        </button>
      </div>

      <Show when={view().pendingDelete}>
        {(pending) => (
          <ConfirmDialog
            destructive
            title={strings.deleteWorkspace}
            message={fill(strings.deleteWorkspaceConfirm, { title: pending().title })}
            confirmLabel={strings.deleteWorkspace}
            cancelLabel={strings.cancel}
            onCancel={() => {
              manage.cancelDelete();
            }}
            onConfirm={() => {
              manage.confirmDelete();
            }}
          />
        )}
      </Show>
    </ModalDialog>
  );
}
