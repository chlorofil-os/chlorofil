/**
 * The Svelte shell's workspace menu (spec 05-shell §1.3), for `WorkspaceMenu.svelte` and the
 * panel's workspace header: shell-common's groups (`workspaceMenuGroups`) in its two columns
 * (`workspaceMenuColumns`) over the save status line, which is an item opening the conflict dialog
 * while conflicts are listed (spec 06-persistence-sync §1.1); and the save status itself
 * (`useSyncStatus`), also the classic top bar's indicator. Re-read on every workspace, tool list,
 * panel and directory change.
 */
import {
  ASSISTANT_TYPE,
  type IconRef,
  selectShellLayout,
  selectSyncStatus,
  type SyncStatus,
  type WorkspaceEntry,
  type WorkspaceId,
} from "@/core";
import { controllerState } from "@/bindings/svelte";
import { type MenuEntry, modShortcut } from "@/shell-common/menuEntries";
import { syncStatusText } from "@/shell-common/strings";
import {
  assistantDocked,
  SYNC_STATUS_ICONS,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "@/shell-common/workspaceMenu";
import { type Current, currentOf, toolsCurrent, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** The save status as the shell draws it: its words, icon and whether it is a problem. */
export interface SyncStatusView {
  readonly status: SyncStatus;
  readonly text: string;
  readonly icon: IconRef;
  readonly alert: boolean;
}

/** The save and sync status (spec 05-shell §1.3, 06-persistence-sync §1.1). */
export function useSyncStatus(shell: SvelteShell): Current<SyncStatusView> {
  const { store, config } = shell.context;
  const status = workspaceCurrent(store, selectSyncStatus);
  const view = $derived.by(() => {
    const now = status.current;
    return {
      status: now,
      text: syncStatusText(config.strings, now),
      icon: { name: SYNC_STATUS_ICONS[now.state] },
      alert: now.state === "error" || now.state === "conflict",
    };
  });
  return {
    get current() {
      return view;
    },
  };
}

/** The workspace directory of a mount with more than one workspace, or null. */
type Directory = { active: WorkspaceId; entries: readonly WorkspaceEntry[] } | null;

/** The workspace directory, re-read on every change of the directory's root store. */
function useDirectory(shell: SvelteShell): Current<Directory> {
  const root = shell.workspaces?.root;
  let cached: Directory = null;
  let seen: unknown;
  const read = (): Directory => {
    const now = root?.getState();
    if (!now) return null;
    if (now !== seen) {
      seen = now;
      cached = { active: now.active, entries: now.directory };
    }
    return cached;
  };
  return root ? currentOf(read, (changed) => root.subscribe(changed)) : { current: null };
}

/** Marks the `[⋯]` button, so the shell can return focus to it after a layout switch. */
export const WORKSPACE_MENU_BUTTON_ATTR = "data-workspace-menu-button";

let statusIds = 0;

/** What the workspace menu's popup takes. */
export interface WorkspaceMenuState {
  readonly entries: MenuEntry[];
  /** The status line's id while it is a line (the menu's `aria-describedby`). */
  readonly describedBy: string | undefined;
}

/** The workspace menu's entries (spec 05-shell §1.3). */
export function useWorkspaceMenu(shell: SvelteShell): WorkspaceMenuState {
  const { context, panel, dialogs, manageWorkspaces } = shell;
  const { registry, store, config, layout } = context;
  const { strings } = config;
  const state = workspaceCurrent(store, (now) => now);
  const revision = toolsCurrent(registry);
  const panelOpen = controllerState(panel, (now) => now.view.open);
  const directory = useDirectory(shell);
  const sync = useSyncStatus(shell);
  statusIds += 1;
  const statusId = `chlorofil-sync-status-${String(statusIds)}`;
  const conflicted = $derived(sync.current.status.state === "conflict");
  const entries = $derived.by((): MenuEntry[] => {
    void revision.current;
    const now = state.current;
    const listed = directory.current;
    const groups = workspaceMenuGroups({
      registry,
      strings,
      theme: now.ui.theme,
      layout: selectShellLayout(now, layout),
      layoutOptions: layout,
      panelOpen: panelOpen.current,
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
    const status = sync.current;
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
      conflicted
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
    get entries() {
      return entries;
    },
    get describedBy() {
      return conflicted ? undefined : statusId;
    },
  };
}
