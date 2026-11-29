/**
 * "Manage workspaces…" (spec 05-shell §1.2, decision 108), as the React shell's
 * `ManageWorkspacesDialog`: one row per workspace (`data-workspace-row`) to open, rename and
 * delete it, and "New workspace…". Delete asks first and is disabled with the tool's reason on the
 * last workspace. The dialog stays open on a rename or delete; opening or creating a workspace
 * closes it. The title form replaces "New workspace…" while open and takes focus (also when opened
 * with `create`); Cancel brings the button back with focus. State and calls: dialogs.ts
 * `useManageWorkspaces`.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX, Show } from "solid-js";
import {
  fieldInput,
  workspaceActiveBadge,
  workspaceRow,
  workspaceRowDelete,
  workspaceRowName,
  workspaceRowRename,
} from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import type { WorkspaceRow } from "@/shell-common/workspaces";
import { inputValue, textButton, useManageWorkspaces } from "./dialogs";
import { KeyedFor } from "./dom";
import { watch } from "./reactive";
import type { SolidShell } from "./shell";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";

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
  const state = useManageWorkspaces(shell, create, close);
  const titleId = createUniqueId();
  let titleInput: HTMLInputElement | undefined;
  let newButton: HTMLButtonElement | undefined;
  let renameInput: HTMLInputElement | undefined;
  let refocusNew = false;
  watch(state.creating, (now) => {
    if (now) titleInput?.focus();
    else if (refocusNew) newButton?.focus();
    refocusNew = false;
  });
  watch(
    () => state.editing()?.id,
    (id) => {
      if (id !== undefined) renameInput?.focus();
    },
  );
  const cancelCreate = () => {
    refocusNew = true;
    state.setNewTitle("");
    state.setCreating(false);
  };
  const onRenameKey = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      state.saveRename();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      state.cancelRename();
    }
  };
  const askDelete = (row: WorkspaceRow) => {
    state.setPendingDelete({ id: row.id, title: row.title });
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
        <Show when={!state.creating()}>
          <button
            ref={newButton}
            type="button"
            class={textButton("secondary", "inline-flex shrink-0 items-center gap-1.5")}
            on:click={() => {
              state.setCreating(true);
            }}
          >
            <Icon icon={{ name: "plus" }} resolver={shell.iconResolver} iconClass="h-4 w-4" />
            {strings.newWorkspace}
          </button>
        </Show>
      </div>

      <Show when={state.creating()}>
        <form
          class="flex gap-2"
          on:submit={(event) => {
            event.preventDefault();
            state.submitCreate();
          }}
        >
          <input
            ref={titleInput}
            type="text"
            class={fieldInput}
            aria-label={strings.newWorkspacePlaceholder}
            placeholder={strings.newWorkspacePlaceholder}
            value={state.newTitle()}
            on:input={(event) => {
              state.setNewTitle(inputValue(event));
            }}
          />
          <button type="submit" class={textButton("primary")}>
            {strings.addWorkspace}
          </button>
          <button type="button" class={textButton("ghost")} on:click={cancelCreate}>
            {strings.cancel}
          </button>
        </form>
      </Show>

      <ul class="flex max-h-80 flex-col gap-2 overflow-y-auto">
        <KeyedFor each={state.rows()} by={(row) => row.id}>
          {(row) => (
            <li data-workspace-row={row().id} class={workspaceRow}>
              <div class="flex min-w-0 flex-1 items-center gap-2">
                <Show
                  when={state.editing()?.id === row().id ? state.editing() : null}
                  fallback={
                    <button
                      type="button"
                      class={workspaceRowName}
                      on:click={() => {
                        state.open(row());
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
                        state.setEditing({ id: row().id, title: inputValue(event) });
                      }}
                      on:blur={() => {
                        state.saveRename();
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
                <Show when={state.editing()?.id !== row().id}>
                  <button
                    type="button"
                    class={textButton("ghost", workspaceRowRename)}
                    on:click={() => {
                      state.startRename(row());
                    }}
                  >
                    {strings.rename}
                  </button>
                </Show>
                <button
                  type="button"
                  aria-label={strings.deleteWorkspace}
                  disabled={row().deleteReason !== null}
                  title={row().deleteReason ?? strings.deleteWorkspace}
                  aria-description={row().deleteReason ?? undefined}
                  class={textButton("ghost", workspaceRowDelete)}
                  on:click={() => {
                    askDelete(row());
                  }}
                >
                  <Icon
                    icon={{ name: "trash-2" }}
                    resolver={shell.iconResolver}
                    iconClass="h-4 w-4"
                  />
                </button>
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

      <Show when={state.pendingDelete()}>
        {(pending) => (
          <ConfirmDialog
            destructive
            title={strings.deleteWorkspace}
            message={fill(strings.deleteWorkspaceConfirm, { title: pending().title })}
            confirmLabel={strings.deleteWorkspace}
            cancelLabel={strings.cancel}
            onCancel={() => {
              state.setPendingDelete(null);
            }}
            onConfirm={() => {
              state.confirmDelete();
            }}
          />
        )}
      </Show>
    </ModalDialog>
  );
}
