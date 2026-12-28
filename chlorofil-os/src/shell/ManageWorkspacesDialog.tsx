import { useEffect, useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  useCommandRegistry,
  useControllerSnapshot,
  useControllerStart,
} from "@/bindings/react";
import { Button, ConfirmDialog, Modal } from "@/components/ui";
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
import { createManageWorkspacesController, MANAGE_TABS } from "@/shell-common/manageWorkspacesController";
import { fill, type ShellConfig } from "@/shell-common/strings";
import { newWorkspaceArgs, rootTypeChoices } from "@/shell-common/workspaces";
import { cn } from "@/lib/cn";
import { MembersPanel, TenantPicker } from "./Tenancy";
import { useWorkspacesHandle } from "./useWorkspacesHandle";

/**
 * "Manage workspaces…" (spec 05-shell §1.2, §1.3): the workspaces to open, rename and delete, and
 * "New workspace…"; the tenant picker with more than one tenant; a Members tab while member writes
 * are offered. It stays open on a rename or delete; opening or creating a workspace closes it.
 */
export function ManageWorkspacesDialog({
  create,
  config,
  onClose,
}: {
  /** Opens with the new workspace's title field ("New workspace…"). */
  create: boolean;
  config: ShellConfig;
  onClose: () => void;
}) {
  const { strings } = config;
  const registry = useCommandRegistry();
  const workspaces = useWorkspacesHandle();
  const [dialog] = useState(() =>
    createManageWorkspacesController(
      { registry, config },
      { workspaces, create, close: onClose },
    ),
  );
  useControllerStart(dialog);
  const view = useControllerSnapshot(dialog);
  const { creating, tab, onMembers, editing, pendingDelete } = view;
  const titleId = useId();
  const tabsId = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const refocusNew = useRef(false);
  useEffect(() => {
    if (creating || !refocusNew.current) return;
    refocusNew.current = false;
    newButtonRef.current?.focus();
  }, [creating]);
  const rootTypes = rootTypeChoices(workspaces, strings);

  return (
    <Modal
      open
      labelledBy={titleId}
      {...(create ? { initialFocusRef: titleRef } : {})}
      className="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
      onDismiss={onClose}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={titleId} className="text-lg font-semibold text-foreground">
          {strings.manageWorkspacesTitle}
        </h2>
        {creating || tab === "members" ? null : (
          <Button
            ref={newButtonRef}
            variant="secondary"
            className="inline-flex shrink-0 items-center gap-1.5"
            onClick={dialog.startCreate}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden />
            {strings.newWorkspace}
          </Button>
        )}
      </div>

      <TenantPicker strings={strings} />

      {view.tabs ? (
        <div role="tablist" className={dialogTabList}>
          {MANAGE_TABS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`${tabsId}-${key}`}
              data-workspaces-tab={key}
              aria-selected={tab === key}
              aria-controls={`${tabsId}-panel`}
              className={cn(dialogTab, tab === key && dialogTabActive)}
              onClick={() => dialog.selectTab(key)}
            >
              {key === "workspaces" ? strings.workspacesTab : strings.membersTab}
            </button>
          ))}
        </div>
      ) : null}

      {onMembers ? (
        <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-members`}>
          <MembersPanel strings={strings} />
        </div>
      ) : null}

      {onMembers || !creating ? null : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dialog.submitCreate(newWorkspaceArgs(view.newTitle, e.currentTarget));
          }}
          className="flex gap-2"
        >
          <input
            ref={titleRef}
            type="text"
            className={fieldInput}
            aria-label={strings.newWorkspacePlaceholder}
            placeholder={strings.newWorkspacePlaceholder}
            value={view.newTitle}
            onChange={(e) => dialog.setNewTitle(e.currentTarget.value)}
            autoFocus
          />
          {rootTypes ? (
            <select
              name="rootType"
              data-new-workspace-root-type=""
              className={rootTypeSelect}
              aria-label={strings.newWorkspaceRootType}
              defaultValue={rootTypes.value}
            >
              {rootTypes.options.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          ) : null}
          <Button type="submit" variant="primary">
            {strings.addWorkspace}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              refocusNew.current = true;
              dialog.cancelCreate();
            }}
          >
            {strings.cancel}
          </Button>
        </form>
      )}

      <ul
        className={cn(
          "flex max-h-80 flex-col gap-2 overflow-y-auto",
          onMembers && "hidden",
        )}
      >
        {view.rows.map((row) => (
          <li key={row.id} data-workspace-row={row.id} className={workspaceRow}>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {editing?.id === row.id ? (
                <input
                  type="text"
                  className={fieldInput}
                  aria-label={strings.rename}
                  value={editing.title}
                  onChange={(e) => dialog.setRename(e.currentTarget.value)}
                  onBlur={dialog.saveRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      dialog.saveRename();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      dialog.cancelRename();
                    }
                  }}
                  autoFocus
                />
              ) : (
                <button
                  type="button"
                  className={workspaceRowName}
                  onClick={() => dialog.open(row)}
                >
                  {row.title}
                </button>
              )}
              {row.active ? (
                <span className={workspaceActiveBadge}>{strings.activeWorkspaceBadge}</span>
              ) : null}
              {row.pending ? (
                <span className="text-xs text-muted-foreground">{strings.workspacePending}</span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {editing?.id === row.id ? null : (
                <Button
                  variant="ghost"
                  className={workspaceRowRename}
                  onClick={() => dialog.startRename(row)}
                >
                  {strings.rename}
                </Button>
              )}
              <Button
                variant="ghost"
                aria-label={strings.deleteWorkspace}
                disabled={row.deleteReason !== null}
                title={row.deleteReason ?? strings.deleteWorkspace}
                {...(row.deleteReason === null ? {} : { "aria-description": row.deleteReason })}
                className={workspaceRowDelete}
                onClick={() => dialog.askDelete(row)}
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex justify-end pt-2">
        <Button variant="secondary" onClick={onClose}>
          {strings.close}
        </Button>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        destructive
        title={strings.deleteWorkspace}
        message={
          pendingDelete ? fill(strings.deleteWorkspaceConfirm, { title: pendingDelete.title }) : ""
        }
        confirmLabel={strings.deleteWorkspace}
        cancelLabel={strings.cancel}
        onCancel={dialog.cancelDelete}
        onConfirm={dialog.confirmDelete}
      />
    </Modal>
  );
}
