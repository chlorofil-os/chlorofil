/**
 * The workspace menu as the shells' menus draw it: workspaceMenu.ts's groups in two columns over
 * the save status line.
 */
import {
  ASSISTANT_TYPE,
  type IconRef,
  managesWorkspaces,
  selectShellLayout,
  selectSyncStatus,
  type SyncStatus,
} from "@/core";
import { type MenuEntry, modShortcut } from "./menuEntries";
import type { ShellModel } from "./shellModel";
import { type ShellStrings, syncStatusText } from "./strings";
import {
  assistantDocked,
  SYNC_STATUS_ICONS,
  type WorkspaceMenuGroup,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "./workspaceMenu";

/** Marks the `[⋯]` button, so the shell can return focus to it after a layout switch. */
export const WORKSPACE_MENU_BUTTON_ATTR = "data-workspace-menu-button";

export interface SyncStatusView {
  readonly status: SyncStatus;
  readonly text: string;
  readonly icon: IconRef;
  /** A problem: an error or conflicts. */
  readonly alert: boolean;
}

export function syncStatusView(strings: ShellStrings, status: SyncStatus): SyncStatusView {
  return {
    status,
    text: syncStatusText(strings, status),
    icon: { name: SYNC_STATUS_ICONS[status.state] },
    alert: status.state === "error" || status.state === "conflict",
  };
}

let statusIds = 0;

/** A fresh id for a workspace menu's status line. */
export function syncStatusId(): string {
  statusIds += 1;
  return `chlorofil-sync-status-${String(statusIds)}`;
}

export interface WorkspaceMenuView {
  readonly entries: readonly MenuEntry[];
  /** The status line's id while it is a line (the menu's `aria-describedby`). */
  readonly describedBy: string | undefined;
}

/** What the menu reads of a shell, and where its choices go. */
interface WorkspaceMenuShell extends Pick<ShellModel, "context" | "workspaces"> {
  readonly panel: Pick<ShellModel["panel"], "snapshot">;
  readonly dialogs: Pick<ShellModel["dialogs"], "showConflicts">;
  readonly manageWorkspaces: Pick<ShellModel["manageWorkspaces"], "set">;
}

const groupEntry = (group: WorkspaceMenuGroup): MenuEntry => ({
  kind: "group",
  key: group.key,
  label: group.label,
  entries: group.items.map(({ icon, modKey, checked, checkbox, ...item }) => ({
    kind: "item",
    ...item,
    ...(icon ? { icon: { name: icon } } : {}),
    ...(checked === undefined
      ? {}
      : { role: checkbox ? "menuitemcheckbox" : "menuitemradio", checked }),
    ...(modKey ? { shortcut: modShortcut(modKey) } : {}),
  })),
});

/**
 * The workspace menu now. It reads the store, the registry, the panel and the directory: a shell
 * calls it again when one of them changes.
 */
export function workspaceMenuView(shell: WorkspaceMenuShell, statusId: string): WorkspaceMenuView {
  const { store, registry, config, layout } = shell.context;
  const { strings } = config;
  const now = store.getState();
  const directory = shell.workspaces?.root.getState();
  const groups = workspaceMenuGroups({
    registry,
    strings,
    theme: now.ui.theme,
    layout: selectShellLayout(now, layout),
    layoutOptions: layout,
    transfer: config.transfer,
    panelOpen: shell.panel.snapshot().view.open,
    assistantOpen: assistantDocked(now, ASSISTANT_TYPE),
    tree: () => store.getState().tree,
    workspaces: directory
      ? {
          directory: directory.directory,
          manages: !!shell.workspaces && managesWorkspaces(shell.workspaces.directory),
          active: directory.active,
          manage: (create) => shell.manageWorkspaces.set(create ? "create" : "list"),
          tenants: directory.tenants,
          activeTenant: directory.activeTenant,
          me: directory.me,
        }
      : null,
  });
  const { status, text, icon, alert } = syncStatusView(strings, selectSyncStatus(now));
  const conflicted = status.state === "conflict";
  return {
    entries: [
      {
        kind: "columns",
        key: "groups",
        columns: workspaceMenuColumns(groups, (group) => group.key).map((column) =>
          column.flatMap((group, i): MenuEntry[] => [
            ...(i > 0 ? [{ kind: "separator", key: `before-${group.key}` } as const] : []),
            groupEntry(group),
          ]),
        ),
      },
      { kind: "separator", key: "s4" },
      conflicted
        ? {
            kind: "item",
            key: "status",
            label: text,
            icon: { name: "triangle-alert" },
            onSelect: shell.dialogs.showConflicts,
          }
        : { kind: "status", key: "status", id: statusId, text, icon, alert },
    ],
    describedBy: conflicted ? undefined : statusId,
  };
}
