/**
 * Persisted size warning (spec 05-shell §10): the serialised workspace state against a 4MB
 * threshold, under the ~5MB localStorage limit. Sizes are UTF-16 code units of the JSON, the unit
 * localStorage quotas count.
 */
import type { WorkspaceState } from "./model";

/** Above this serialised size (4MB, 4,194,304 code units) the shells show the size warning. */
export const PERSISTED_SIZE_WARNING = 4 * 1024 * 1024;

/**
 * The serialised size of the persisted fields, `tree` and `ui`, as a storage adapter saves them.
 */
export function serialisedSize(state: Pick<WorkspaceState, "tree" | "ui">): number {
  return JSON.stringify({ tree: state.tree, ui: state.ui }).length;
}

/** Whether a serialised size is over the warning threshold (strictly above 4MB). */
export function isOversize(size: number): boolean {
  return size > PERSISTED_SIZE_WARNING;
}
