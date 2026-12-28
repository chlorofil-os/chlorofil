/** The workspace menu (spec 05-shell §1.3) and the save status, kept current by Svelte. */
import { selectSyncStatus } from "@/core";
import { controllerState } from "@/bindings/svelte";
import {
  syncStatusId,
  syncStatusView,
  type SyncStatusView,
  workspaceMenuView,
  type WorkspaceMenuView,
} from "@/shell-common/workspaceMenuEntries";
import { type Current, toolsCurrent, workspaceCurrent, workspacesCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** The save and sync status (spec 05-shell §1.3, 06-persistence-sync §1.1). */
export function useSyncStatus(shell: SvelteShell): Current<SyncStatusView> {
  const { store, config } = shell.context;
  const status = workspaceCurrent(store, selectSyncStatus);
  const view = $derived(syncStatusView(config.strings, status.current));
  return {
    get current() {
      return view;
    },
  };
}

/** The workspace menu's entries (spec 05-shell §1.3). */
export function useWorkspaceMenu(shell: SvelteShell): Current<WorkspaceMenuView> {
  const { store, registry } = shell.context;
  const state = workspaceCurrent(store, (now) => now);
  const revision = toolsCurrent(registry);
  const panelOpen = controllerState(shell.panel, (now) => now.view.open);
  const directory = workspacesCurrent(shell.workspaces?.root);
  const statusId = syncStatusId();
  const view = $derived.by(() => {
    void state.current;
    void revision.current;
    void panelOpen.current;
    void directory.current;
    return workspaceMenuView(shell, statusId);
  });
  return {
    get current() {
      return view;
    },
  };
}
