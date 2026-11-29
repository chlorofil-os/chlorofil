/**
 * Whole-workspace export and import (spec 06-persistence-sync §3): the file format, its validation
 * and the UI state an imported workspace starts with. Pure: the download and the file picker are
 * browser modules (core/browser/download.ts), the replace is the `replaceWorkspace` action.
 */
import { isPlainObject } from "./jsonSchema";
import { type CardNode, ROOT_ID, type UiState } from "./model";
import { selectDescendantCount } from "./selectors";
import { parseTree } from "./validate";
import { initialState } from "./workspace";

/** The `format` field every export file carries. */
export const EXPORT_FORMAT = "chlorofil.workspace";

/** An export file: the tree only; UI state is not exported. */
export interface ExportFile {
  readonly format: typeof EXPORT_FORMAT;
  /** ISO time. */
  readonly exportedAt: string;
  readonly tree: CardNode;
}

export function exportFile(tree: CardNode, now: Date): ExportFile {
  const cleanTree = stripDockCards(tree);
  return { format: EXPORT_FORMAT, exportedAt: now.toISOString(), tree: cleanTree };
}

function stripDockCards(node: CardNode): CardNode {
  const children = node.children.filter((c) => c.type !== "dock").map(stripDockCards);
  return children.length === node.children.length ? node : { ...node, children };
}

/**
 * `chlorofil-workspace-YYYY-MM-DD.json`, in local time; with `title` (more than one
 * workspace) `chlorofil-<title slug>-YYYY-MM-DD.json`.
 */
export function exportFileName(now: Date, title?: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (title) {
    const slug = title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (slug) {
      return `chlorofil-${slug}-${day}.json`;
    }
  }
  return `chlorofil-workspace-${day}.json`;
}

/** Cards in a workspace, the root not counted: the N and M of the import dialog. */
export function cardCount(tree: CardNode): number {
  return selectDescendantCount(tree, ROOT_ID);
}

export type ImportResult =
  | { readonly ok: true; readonly tree: CardNode }
  | { readonly ok: false; readonly error: string };

/**
 * A parsed import file checked (spec 06-persistence-sync §3): the `format`, then the tree as a
 * stored workspace is checked on load (unique ids, root `"root"`, every node complete). The root
 * must be of `rootType`, the type of this app's root, or the next load would discard the workspace.
 */
export function parseExportFile(raw: unknown, rootType: string): ImportResult {
  if (!isPlainObject(raw)) return { ok: false, error: "The file is not a workspace export." };
  if (raw["format"] !== EXPORT_FORMAT) {
    return { ok: false, error: `The file's format is not "${EXPORT_FORMAT}".` };
  }
  const tree = parseTree(raw["tree"]);
  if (typeof tree === "string") return { ok: false, error: `Invalid workspace: ${tree}.` };
  if (tree.type !== rootType) {
    const error = `The file's root is a ${tree.type} card; this workspace's root is a ${rootType} card.`;
    return { ok: false, error };
  }
  return { ok: true, tree: stripDockCards(tree) };
}

/**
 * The UI state of an imported workspace: focus on the root, nothing recent, pinned or expanded
 * but the root, nothing docked; the device's theme, layout, panel, panel width, panel sections,
 * dock width and height, single-key shortcut choice, debug modes and tool approvals are kept.
 */
export function importedUi(ui: UiState): UiState {
  const { panelVisible, panelWidth, shellLayout, collapsedSections, dockWidth, theme } = ui;
  const { singleKeys, debugModes, toolApprovals, dockHeight } = ui;
  return {
    ...initialState.ui,
    theme,
    ...(singleKeys === undefined ? {} : { singleKeys }),
    ...(debugModes === undefined ? {} : { debugModes }),
    ...(toolApprovals === undefined ? {} : { toolApprovals }),
    ...(panelVisible === undefined ? {} : { panelVisible }),
    ...(panelWidth === undefined ? {} : { panelWidth }),
    ...(dockWidth === undefined ? {} : { dockWidth }),
    ...(dockHeight === undefined ? {} : { dockHeight }),
    ...(shellLayout === undefined ? {} : { shellLayout }),
    ...(collapsedSections === undefined ? {} : { collapsedSections }),
  };
}
