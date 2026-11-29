/**
 * The Vue shell's workspace menu (spec 05-shell §1.3), for `WorkspaceMenu.vue` and the panel's
 * workspace header: shell-common's groups (`workspaceMenuGroups`) in its two columns
 * (`workspaceMenuColumns`) over the save status line, which is an item opening the conflict dialog
 * while conflicts are listed (spec 06-persistence-sync §1.1); and the save status itself
 * (`useSyncStatus`), also the classic top bar's indicator. Re-read on every workspace, tool list,
 * panel and directory change.
 */
import { computed, type ComputedRef, onScopeDispose, shallowRef } from "vue";
import {
  ASSISTANT_TYPE,
  type IconRef,
  selectShellLayout,
  selectSyncStatus,
  type SyncStatus,
  type WorkspaceEntry,
  type WorkspaceId,
} from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import { syncStatusText } from "@/shell-common/strings";
import {
  assistantDocked,
  SYNC_STATUS_ICONS,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "@/shell-common/workspaceMenu";
import { type MenuEntry, modShortcut } from "./menu";
import type { VueShell } from "./shell";
import { useToolRevision } from "./toolbar";

/** The save status as the shell draws it: its words, icon and whether it is a problem. */
export interface SyncStatusView {
  readonly status: SyncStatus;
  readonly text: string;
  readonly icon: IconRef;
  readonly alert: boolean;
}

/** The save and sync status (spec 05-shell §1.3, 06-persistence-sync §1.1). */
export function useSyncStatus(shell: VueShell): ComputedRef<SyncStatusView> {
  const { store, config } = shell.context;
  const status = useWorkspace(store, selectSyncStatus);
  return computed(() => {
    const now = status.value;
    return {
      status: now,
      text: syncStatusText(config.strings, now),
      icon: { name: SYNC_STATUS_ICONS[now.state] },
      alert: now.state === "error" || now.state === "conflict",
    };
  });
}

/** The workspace directory of a mount with more than one workspace, or null. */
function useDirectory(shell: VueShell) {
  const root = shell.workspaces?.root;
  const read = (): { active: WorkspaceId; entries: readonly WorkspaceEntry[] } | null => {
    const now = root?.getState();
    return now ? { active: now.active, entries: now.directory } : null;
  };
  const directory = shallowRef(read());
  if (root) {
    onScopeDispose(
      root.subscribe(() => {
        directory.value = read();
      }),
    );
  }
  return directory;
}

/** Marks the `[⋯]` button, so the shell can return focus to it after a layout switch. */
export const WORKSPACE_MENU_BUTTON_ATTR = "data-workspace-menu-button";

let statusIds = 0;

/** What the workspace menu's popup takes. */
export interface WorkspaceMenuState {
  readonly entries: ComputedRef<MenuEntry[]>;
  /** The status line's id while it is a line (the menu's `aria-describedby`). */
  readonly describedBy: ComputedRef<string | undefined>;
}

/** The workspace menu's entries (spec 05-shell §1.3). */
export function useWorkspaceMenu(shell: VueShell): WorkspaceMenuState {
  const { context, panel, dialogs, manageWorkspaces } = shell;
  const { registry, store, config, layout } = context;
  const { strings } = config;
  const state = useWorkspace(store, (now) => now);
  const revision = useToolRevision(shell);
  const panelOpen = useControllerSelect(panel, (now) => now.view.open);
  const directory = useDirectory(shell);
  const sync = useSyncStatus(shell);
  statusIds += 1;
  const statusId = `chlorofil-sync-status-${String(statusIds)}`;
  const conflicted = computed(() => sync.value.status.state === "conflict");

  const entries = computed<MenuEntry[]>(() => {
    void revision.value;
    const now = state.value;
    const listed = directory.value;
    const groups = workspaceMenuGroups({
      registry,
      strings,
      theme: now.ui.theme,
      layout: selectShellLayout(now, layout),
      layoutOptions: layout,
      panelOpen: panelOpen.value,
      assistantOpen: assistantDocked(now, ASSISTANT_TYPE),
      tree: () => store.getState().tree,
      workspaces: listed
        ? {
            directory: listed.entries,
            active: listed.active,
            manage: (create) => manageWorkspaces.set(create ? "create" : "list"),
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
    const status = sync.value;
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
      conflicted.value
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
    describedBy: computed(() => (conflicted.value ? undefined : statusId)),
  };
}
