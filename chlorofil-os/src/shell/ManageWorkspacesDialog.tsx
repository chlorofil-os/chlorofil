import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useCommandRegistry, useUiCall, useWorkspaces } from "@/bindings/react";
import { Button, ConfirmDialog, Modal } from "@/components/ui";
import type { WorkspaceId } from "@/core";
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
import { fill, type ShellStrings } from "@/shell-common/strings";
import { membersOffered } from "@/shell-common/tenancy";
import { newWorkspaceArgs, rootTypeChoices, workspaceRows } from "@/shell-common/workspaces";
import { cn } from "@/lib/cn";
import { MembersPanel, TenantPicker } from "./Tenancy";

/**
 * "Manage workspaces…" (spec 05-shell §1.2, decision 108): one row per workspace
 * (shell-common/workspaces.ts `workspaceRows`) to open, rename and delete it, and "New
 * workspace…". Every action is a `workspace.directory.*` call with caller `ui`; Delete asks first
 * and is disabled with the tool's reason on the last workspace. The dialog stays open on a
 * rename or delete; opening or creating a workspace closes it. The title form replaces the "New
 * workspace…" button while it is open and takes focus (also when opened with `create`); Cancel
 * brings the button back with focus. Rows and buttons take shell-common's classes, shared with the
 * Web Components shell; Add, the form's submit, is `primary` (DS §2.9: a form's commit action).
 * With more than one tenant the tenant picker heads it (decision 317); while member writes are
 * offered the tabs Workspaces and Members split it, Members drawing `MembersPanel` (decision 318).
 */
export function ManageWorkspacesDialog({
  open,
  create = false,
  strings,
  onClose,
}: {
  open: boolean;
  /** Opens with the new workspace's title field ("New workspace…"). */
  create?: boolean;
  strings: ShellStrings;
  onClose: () => void;
}) {
  const titleId = useId();
  const registry = useCommandRegistry();
  const { workspaces, entries, activeId } = useWorkspaces();
  const call = useUiCall();
  const rows = useMemo(
    () => (workspaces ? workspaceRows(workspaces, registry, strings) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entries, activeId: the listing changed
    [workspaces, registry, strings, entries, activeId],
  );
  const [editing, setEditing] = useState<{ id: WorkspaceId; title: string } | null>(null);
  const [creating, setCreating] = useState(create);
  const [newTitle, setNewTitle] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{ id: WorkspaceId; title: string } | null>(
    null,
  );
  const [tab, setTab] = useState<"workspaces" | "members">("workspaces");
  const tabsId = useId();
  const withMembers = membersOffered(registry);
  const cancelled = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const refocusNew = useRef(false);
  useEffect(() => {
    if (creating || !refocusNew.current) return;
    refocusNew.current = false;
    newButtonRef.current?.focus();
  }, [creating]);

  const saveRename = () => {
    if (cancelled.current || !editing) {
      cancelled.current = false;
      return;
    }
    const title = editing.title.trim();
    const row = rows.find((r) => r.id === editing.id);
    if (title && row && title !== row.title) {
      void call("workspace.directory.rename", { workspaceId: editing.id, title });
    }
    setEditing(null);
  };

  const rootTypes = rootTypeChoices(workspaces, strings);
  const submitCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void call("workspace.directory.create", newWorkspaceArgs(newTitle, event.currentTarget));
    setNewTitle("");
    setCreating(false);
    onClose();
  };

  return (
    <Modal
      open={open}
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
            onClick={() => setCreating(true)}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden />
            {strings.newWorkspace}
          </Button>
        )}
      </div>

      <TenantPicker strings={strings} />

      {withMembers ? (
        <div role="tablist" className={dialogTabList}>
          {(["workspaces", "members"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`${tabsId}-${key}`}
              data-workspaces-tab={key}
              aria-selected={tab === key}
              aria-controls={`${tabsId}-panel`}
              className={cn(dialogTab, tab === key && dialogTabActive)}
              onClick={() => setTab(key)}
            >
              {key === "workspaces" ? strings.workspacesTab : strings.membersTab}
            </button>
          ))}
        </div>
      ) : null}

      {withMembers && tab === "members" ? (
        <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-members`}>
          <MembersPanel strings={strings} />
        </div>
      ) : null}

      {tab === "members" && withMembers ? null : creating ? (
        <form onSubmit={submitCreate} className="flex gap-2">
          <input
            ref={titleRef}
            type="text"
            className={fieldInput}
            aria-label={strings.newWorkspacePlaceholder}
            placeholder={strings.newWorkspacePlaceholder}
            value={newTitle}
            onChange={(e) => setNewTitle(e.currentTarget.value)}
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
              setNewTitle("");
              setCreating(false);
            }}
          >
            {strings.cancel}
          </Button>
        </form>
      ) : null}

      <ul
        className={cn(
          "flex max-h-80 flex-col gap-2 overflow-y-auto",
          tab === "members" && withMembers && "hidden",
        )}
      >
        {rows.map((row) => (
          <li key={row.id} data-workspace-row={row.id} className={workspaceRow}>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {editing?.id === row.id ? (
                <input
                  type="text"
                  className={fieldInput}
                  aria-label={strings.rename}
                  value={editing.title}
                  onChange={(e) => setEditing({ id: row.id, title: e.currentTarget.value })}
                  onBlur={saveRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      saveRename();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelled.current = true;
                      setEditing(null);
                    }
                  }}
                  autoFocus
                />
              ) : (
                <button
                  type="button"
                  className={workspaceRowName}
                  onClick={() => {
                    if (!row.active) void call("workspace.directory.open", { workspaceId: row.id });
                    onClose();
                  }}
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
                  onClick={() => {
                    cancelled.current = false;
                    setEditing({ id: row.id, title: row.title });
                  }}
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
                onClick={() => setPendingDelete({ id: row.id, title: row.title })}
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
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            void call("workspace.directory.delete", { workspaceId: pendingDelete.id });
          }
          setPendingDelete(null);
        }}
      />
    </Modal>
  );
}
