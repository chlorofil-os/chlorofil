/**
 * Navigation panel tree rules (spec 05-shell §2.3, WAI-ARIA APG tree view, single-select) every
 * shell applies the same way: which row holds the roving tab stop and what a plain key does on a
 * row. What activating a row does is the panel controller's (panelController.ts).
 */
import {
  type CardId,
  type CardNode,
  type PanelSection,
  selectPath,
  selectRowChildren,
  type TreeRow,
} from "@/core";

/** The panel container's id (spec 10-shell-conformance §3.4), the toggles' `aria-controls`. */
export const NAV_PANEL_ID = "chlorofil-nav-panel";

/** The ids of the three trees (spec 10-shell-conformance §3.4); their headings: `<id>-heading`. */
export const NAV_TREE_IDS: Readonly<Record<PanelSection, string>> = {
  pinned: "chlorofil-nav-pinned",
  recent: "chlorofil-nav-recent",
  cards: "chlorofil-nav-cards",
};

/** Marks the panel toggles: a press on one is not "outside" the overlay panel. */
export const PANEL_TOGGLE_ATTR = "data-panel-toggle";

/** What blocks a hover peek from starting (spec 05-shell §2.3): a modal, a popup menu, a drag. */
export const PEEK_BLOCKERS = '[aria-modal="true"], [data-menu-popup], [data-dragging="true"]';

/** A tree row's left padding in px for its `aria-level` (spec 05-shell §2.3): 12px per level. */
export function treeRowIndent(level: number): number {
  return 4 + (level - 1) * 12;
}

/** A pinned row's suffix for `bin`, from the labels given; undefined when live or unlabelled. */
export function binLabel(
  bin: "trash" | "archive" | undefined,
  inTrash: string | undefined,
  inArchive: string | undefined,
): string | undefined {
  return bin === "trash" ? inTrash : bin === "archive" ? inArchive : undefined;
}

/**
 * The row with the tab stop: the last active one, else its nearest shown ancestor (a collapsed
 * branch hides it), else the first row.
 */
export function tabbableRowId(
  rows: readonly TreeRow[],
  tree: CardNode,
  activeId: CardId,
): CardId | undefined {
  const shown = new Set(rows.map((r) => r.node.id));
  if (shown.has(activeId)) return activeId;
  const ancestor = selectPath(tree, activeId)
    .map((n) => n.id)
    .reverse()
    .find((rowId) => shown.has(rowId));
  return ancestor ?? rows[0]?.node.id;
}

/**
 * What a plain key (no modifier) does on `row`: move the tab stop (`id` undefined: the key is
 * consumed, nothing moves), expand or collapse a row, or activate one; null = not a tree key.
 */
export type TreeKeyAction =
  | { readonly kind: "move"; readonly id: CardId | undefined }
  | { readonly kind: "toggle"; readonly id: CardId; readonly expanded: boolean }
  | { readonly kind: "activate"; readonly id: CardId }
  | { readonly kind: "select"; readonly id: CardId }
  | null;

/**
 * ↑/↓, Home/End move; → expands a collapsed row, else enters its first child row; ← collapses an
 * expanded row (never the root), else goes to the parent; Enter activates; Space activates, or in
 * a multi-selectable tree (the Cards tree, spec 05-shell §2.3, decision 157) toggles the row's
 * selection; a printable character moves to the next row whose title starts with it (type-ahead,
 * wrapping).
 */
export function treeKeyAction(
  rows: readonly TreeRow[],
  row: TreeRow,
  key: string,
  multiselect = false,
): TreeKeyAction {
  const index = rows.indexOf(row);
  const move = (id: CardId | undefined): TreeKeyAction => ({ kind: "move", id });
  switch (key) {
    case "ArrowDown":
      return move(rows[index + 1]?.node.id);
    case "ArrowUp":
      return move(rows[index - 1]?.node.id);
    case "Home":
      return move(rows[0]?.node.id);
    case "End":
      return move(rows.at(-1)?.node.id);
    case "ArrowRight":
      if (row.expanded === undefined) return null;
      return row.expanded
        ? move(selectRowChildren(row.node)[0]?.id)
        : { kind: "toggle", id: row.node.id, expanded: true };
    case "ArrowLeft":
      return row.expanded && row.parentId !== undefined
        ? { kind: "toggle", id: row.node.id, expanded: false }
        : move(row.parentId);
    case " ":
      return multiselect && row.parentId !== undefined
        ? { kind: "select", id: row.node.id }
        : { kind: "activate", id: row.node.id };
    case "Enter":
      return { kind: "activate", id: row.node.id };
    default: {
      if (key.length !== 1) return null;
      const char = key.toLowerCase();
      const order = [...rows.slice(index + 1), ...rows.slice(0, index + 1)];
      return move(order.find((r) => r.node.title.toLowerCase().startsWith(char))?.node.id);
    }
  }
}

/**
 * The row Shift+↑/↓ extends the selection to (spec 05-shell §2.3): the previous or next row with
 * the same parent, or undefined at either end of that parent's rows.
 */
export function siblingRow(
  rows: readonly TreeRow[],
  row: TreeRow,
  offset: -1 | 1,
): TreeRow | undefined {
  const siblings = rows.filter((r) => r.parentId === row.parentId && r.parentId !== undefined);
  return siblings[siblings.indexOf(row) + offset];
}
