import { onScopeDispose, type ShallowRef, shallowRef } from "vue";
import type { WorkspacesState } from "@/core";
import type { VueShell } from "./shell";

/** The workspaces root state, re-read on every change; null without them. */
export function useWorkspacesState(shell: VueShell): Readonly<ShallowRef<WorkspacesState | null>> {
  const root = shell.workspaces?.root;
  const state = shallowRef<WorkspacesState | null>(root?.getState() ?? null);
  if (root) {
    onScopeDispose(
      root.subscribe(() => {
        state.value = root.getState();
      }),
    );
  }
  return state;
}
