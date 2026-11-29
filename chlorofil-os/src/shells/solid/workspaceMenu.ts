/**
 * The Solid shell's workspace menu (spec 05-shell §1.3), for `WorkspaceMenu.tsx` and the panel's
 * workspace header: shell-common's groups (`workspaceMenuGroups`) in its two columns
 * (`workspaceMenuColumns`) over the save status line, which is an item opening the conflict dialog
 * while conflicts are listed (spec 06-persistence-sync §1.1); and the save status itself
 * (`useSyncStatus`), also the classic top bar's indicator. Re-read on every workspace, tool list,
 * panel and directory change.
 */
import { type Accessor, createMemo } from "solid-js";
import {
  ASSISTANT_TYPE,
  type IconRef,
  selectShellLayout,
  selectSyncStatus,
  type SyncStatus,
  type WorkspaceEntry,
  type WorkspaceId,
} from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import { syncStatusText } from "@/shell-common/strings";
import {
  assistantDocked,
  SYNC_STATUS_ICONS,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "@/shell-common/workspaceMenu";
import { type MenuEntry, modShortcut } from "@/shell-common/menuEntries";
import { accessorOf, toolsAccessor } from "./reactive";
import type { SolidShell } from "./shell";

/** The save status as the shell draws it: its words, icon and whether it is a problem. */
export interface SyncStatusView {
  readonly status: SyncStatus;
  readonly text: string;
  readonly icon: IconRef;
  readonly alert: boolean;
}

/** The save and sync status (spec 05-shell §1.3, 06-persistence-sync §1.1). */
export function useSyncStatus(shell: SolidShell): Accessor<SyncStatusView> {
  const { store, config } = shell.context;
  const status = useWorkspace(store, selectSyncStatus);
  return createMemo(() => {
    const now = status();
    return {
      status: now,
      text: syncStatusText(config.strings, now),
      icon: { name: SYNC_STATUS_ICONS[now.state] },
      alert: now.state === "error" || now.state === "conflict",
    };
  });
}

/** The workspace directory of a mount with more than one workspace, or null. */
function useDirectory(shell: SolidShell) {
  const root = shell.workspaces?.root;
  const read = (): { active: WorkspaceId; entries: readonly WorkspaceEntry[] } | null => {
    const now = root?.getState();
    return now ? { active: now.active, entries: now.directory } : null;
  };
  return root ? accessorOf(read, (changed) => root.subscribe(changed)) : () => null;
}

/** Marks the `[⋯]` button, so the shell can return focus to it after a layout switch. */
export const WORKSPACE_MENU_BUTTON_ATTR = "data-workspace-menu-button";

let statusIds = 0;

/** What the workspace menu's popup takes. */
export interface WorkspaceMenuState {
  readonly entries: Accessor<MenuEntry[]>;
  /** The status line's id while it is a line (the menu's `aria-describedby`). */
  readonly describedBy: Accessor<string | undefined>;
}

/**
 * The workspace menu's entries (spec 05-shell §1.3), read again each time `opened` turns true: a
 * refusal (`checkCall`, spec 05-shell §1.2) is the registry's answer at open, not at mount.
 */
export function useWorkspaceMenu(shell: SolidShell, opened: Accessor<boolean>): WorkspaceMenuState {
  const { context, panel, dialogs, manageWorkspaces } = shell;
  const { registry, store, config, layout } = context;
  const { strings } = config;
  const state = useWorkspace(store, (now) => now);
  const revision = toolsAccessor(registry);
  const panelOpen = useControllerSelect(panel, (now) => now.view.open);
  const directory = useDirectory(shell);
  const sync = useSyncStatus(shell);
  statusIds += 1;
  const statusId = `chlorofil-sync-status-${String(statusIds)}`;
  const conflicted = createMemo(() => sync().status.state === "conflict");

  const entries = createMemo<MenuEntry[]>(() => {
    revision();
    opened();
    const now = state();
    const listed = directory();
    const groups = workspaceMenuGroups({
      registry,
      strings,
      theme: now.ui.theme,
      layout: selectShellLayout(now, layout),
      layoutOptions: layout,
      panelOpen: panelOpen(),
      assistantOpen: assistantDocked(now, ASSISTANT_TYPE),
      tree: () => store.getState().tree,
      workspaces: listed
        ? {
            directory: listed.entries,
            active: listed.active,
            manage: (create) => {
              manageWorkspaces.set(create ? "create" : "list");
            },
          }
        : null,
    }).map(
      (group): MenuEntry => ({
        kind: "group",
        key: group.key,
        label: group.label,
        entries: group.items.map(
          ({ icon, modKey, checked, checkbox, ...item }): MenuEntry => ({
            kind: "item",
            ...item,
            ...(icon ? { icon: { name: icon } } : {}),
            ...(checked === undefined
              ? {}
              : { role: checkbox ? "menuitemcheckbox" : "menuitemradio", checked }),
            ...(modKey ? { shortcut: modShortcut(modKey) } : {}),
          }),
        ),
      }),
    );
    const status = sync();
    return [
      {
        kind: "columns",
        key: "groups",
        columns: workspaceMenuColumns(groups, (group) => group.key).map((column) =>
          column.flatMap((group, i): MenuEntry[] =>
            i > 0 ? [{ kind: "separator", key: `before-${group.key}` }, group] : [group],
          ),
        ),
      },
      { kind: "separator", key: "s4" },
      conflicted()
        ? {
            kind: "item",
            key: "status",
            label: status.text,
            icon: { name: "triangle-alert" },
            onSelect: dialogs.showConflicts,
          }
        : {
            kind: "status",
            key: "status",
            id: statusId,
            text: status.text,
            icon: status.icon,
            alert: status.alert,
          },
    ];
  });
  return {
    entries,
    describedBy: () => (conflicted() ? undefined : statusId),
  };
}
