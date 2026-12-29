/**
 * Persisted size warning (spec 05-shell §10), under the ~5MB localStorage limit. Sizes are UTF-16
 * code units of the JSON, the unit localStorage quotas count.
 */
import type { WorkspaceState } from "./model";

/** Above this serialised size (4MB) the shells show the size warning. */
export const PERSISTED_SIZE_WARNING = 4 * 1024 * 1024;

/** As a storage adapter saves `state`. */
export function serialisedSize(state: Pick<WorkspaceState, "tree" | "ui">): number {
  return JSON.stringify({ tree: state.tree, ui: state.ui }).length;
}

export function isOversize(size: number): boolean {
  return size > PERSISTED_SIZE_WARNING;
}
