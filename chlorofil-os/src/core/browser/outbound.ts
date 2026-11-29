/**
 * Outbound shell → host events (spec 09-architecture §6), dispatched on the workspace root element
 * with `{ bubbles: true, composed: true }`, not cancelable.
 */
import type { CommandRegistry } from "../commandTypes";
import {
  FOCUS_CHANGE_EVENT,
  SAVE_ERROR_EVENT,
  SYNC_STATUS_EVENT,
  THEME_CHANGE_EVENT,
  TOOL_CALLED_EVENT,
  WORKSPACE_CHANGE_EVENT,
  type WorkspaceEventMap,
} from "../events";
import { selectPath, selectSyncStatus, selectThemeMode } from "../selectors";
import { watch } from "../store";
import type { WorkspaceStore } from "../workspace";
import type { WorkspacesStore } from "../workspaces";
import { SAVE_ERROR_MESSAGE } from "./storage";

function emit<K extends keyof WorkspaceEventMap>(
  root: HTMLElement,
  name: K,
  detail: WorkspaceEventMap[K],
): void {
  root.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}

export interface OutboundSources {
  /** Source of `chlorofil-tool-called`. */
  registry?: CommandRegistry;
  /** Source of `chlorofil-workspace-change` (more than one workspace). */
  workspaces?: WorkspacesStore;
}

/**
 * Focus, theme and sync status from the store: `chlorofil-sync-status` on every status change, and
 * `chlorofil-save-error` on each transition into `error` (spec 06-persistence-sync §1.1,
 * 09-architecture §6); with `workspaces`, `chlorofil-workspace-change` on each switch.
 */
export function createOutboundEvents(
  store: WorkspaceStore,
  root: HTMLElement,
  { registry, workspaces }: OutboundSources = {},
): () => void {
  const offFocus = watch(
    store,
    (state) => state.ui.focusId,
    (focusId, _previous, state) => {
      emit(root, FOCUS_CHANGE_EVENT, {
        id: focusId,
        path: selectPath(state.tree, focusId).map((n) => n.id),
      });
    },
  );

  const offTheme = watch(store, selectThemeMode, (mode) =>
    emit(root, THEME_CHANGE_EVENT, { mode }),
  );

  const offStatus = watch(store, selectSyncStatus, (status, previous) => {
    emit(root, SYNC_STATUS_EVENT, status);
    if (status.state !== "error" || previous.state === "error") return;
    emit(root, SAVE_ERROR_EVENT, { message: status.message ?? SAVE_ERROR_MESSAGE });
  });

  const offCalls = registry?.onToolCalled(({ detail }) => emit(root, TOOL_CALLED_EVENT, detail));

  const offSwitch =
    workspaces &&
    watch(
      workspaces,
      (state) => state.active,
      (workspaceId, _previous, state) => {
        const title = state.directory.find((entry) => entry.id === workspaceId)?.title ?? "";
        emit(root, WORKSPACE_CHANGE_EVENT, { workspaceId, title });
      },
    );

  return () => {
    offFocus();
    offTheme();
    offStatus();
    offCalls?.();
    offSwitch?.();
  };
}
