import { useSyncExternalStore } from "react";
import { useWorkspaces } from "@/bindings/react";
import type { WorkspacesHandle, WorkspacesState } from "@/core";

/** The boot's workspaces: always there inside the shell (decision 250). */
export function useWorkspacesHandle(): WorkspacesHandle {
  const { workspaces } = useWorkspaces();
  if (!workspaces) throw new Error("the shell runs on a boot with workspaces");
  return workspaces;
}

/** The root state of the workspaces, re-rendering on every change. */
export function useWorkspacesState(): WorkspacesState {
  const { subscribe, getState } = useWorkspacesHandle().root;
  return useSyncExternalStore(subscribe, getState, getState);
}
