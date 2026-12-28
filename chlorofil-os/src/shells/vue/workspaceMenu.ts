/** The workspace menu (spec 05-shell §1.3) and the save status, kept current by Vue. */
import { computed, type ComputedRef } from "vue";
import { selectSyncStatus } from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import {
  syncStatusId,
  syncStatusView,
  type SyncStatusView,
  workspaceMenuView,
  type WorkspaceMenuView,
} from "@/shell-common/workspaceMenuEntries";
import type { VueShell } from "./shell";
import { useWorkspacesState } from "./tenancy";
import { useToolRevision } from "./toolbar";

/** The save and sync status (spec 05-shell §1.3, 06-persistence-sync §1.1). */
export function useSyncStatus(shell: VueShell): ComputedRef<SyncStatusView> {
  const { store, config } = shell.context;
  const status = useWorkspace(store, selectSyncStatus);
  return computed(() => syncStatusView(config.strings, status.value));
}

/** The workspace menu's entries (spec 05-shell §1.3). */
export function useWorkspaceMenu(shell: VueShell): ComputedRef<WorkspaceMenuView> {
  const state = useWorkspace(shell.context.store, (now) => now);
  const revision = useToolRevision(shell);
  const panelOpen = useControllerSelect(shell.panel, (now) => now.view.open);
  const directory = useWorkspacesState(shell);
  const statusId = syncStatusId();
  return computed(() => {
    void state.value;
    void revision.value;
    void panelOpen.value;
    void directory.value;
    return workspaceMenuView(shell, statusId);
  });
}
