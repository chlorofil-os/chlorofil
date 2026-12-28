/** The workspace menu (spec 05-shell §1.3) and the save status, kept current by Solid. */
import { type Accessor, createMemo } from "solid-js";
import { selectSyncStatus, type WorkspacesState } from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import {
  syncStatusId,
  syncStatusView,
  type SyncStatusView,
  workspaceMenuView,
  type WorkspaceMenuView,
} from "@/shell-common/workspaceMenuEntries";
import { accessorOf, toolsAccessor } from "./reactive";
import type { SolidShell } from "./shell";

/** The save and sync status (spec 05-shell §1.3, 06-persistence-sync §1.1). */
export function useSyncStatus(shell: SolidShell): Accessor<SyncStatusView> {
  const { store, config } = shell.context;
  const status = useWorkspace(store, selectSyncStatus);
  return createMemo(() => syncStatusView(config.strings, status()));
}

/** The workspaces root state (directory, active one, tenants, user), or null without it. */
export function useWorkspacesState(shell: SolidShell): Accessor<WorkspacesState | null> {
  const root = shell.workspaces?.root;
  return root
    ? accessorOf<WorkspacesState | null>(root.getState, (changed) => root.subscribe(changed))
    : () => null;
}

/**
 * The workspace menu's entries (spec 05-shell §1.3), read again each time `opened` turns true: a
 * refusal (`checkCall`, spec 05-shell §1.2) is the registry's answer at open, not at mount.
 */
export function useWorkspaceMenu(
  shell: SolidShell,
  opened: Accessor<boolean>,
): Accessor<WorkspaceMenuView> {
  const { store, registry } = shell.context;
  const state = useWorkspace(store, (now) => now);
  const revision = toolsAccessor(registry);
  const panelOpen = useControllerSelect(shell.panel, (now) => now.view.open);
  const directory = useWorkspacesState(shell);
  const statusId = syncStatusId();
  return createMemo(() => {
    state();
    revision();
    panelOpen();
    directory();
    opened();
    return workspaceMenuView(shell, statusId);
  });
}
