/**
 * What a storage adapter loads and saves (spec 06-persistence-sync §1.1), and its validation on the
 * way in.
 */
import type { WorkspaceState } from "../model";
import { parseWorkspace } from "../validate";

/**
 * What a storage adapter loads and saves (spec 06-persistence-sync §1.1); the same as
 * core/browser/storage.ts.
 */
export type Persisted = Pick<WorkspaceState, "tree" | "ui">;

/** `state` if it is a valid workspace, with its UI pruned to existing cards; else null. */
export function checked(state: Persisted): Persisted | null {
  const result = parseWorkspace(state);
  return result.ok ? { tree: state.tree, ui: result.state.ui } : null;
}
