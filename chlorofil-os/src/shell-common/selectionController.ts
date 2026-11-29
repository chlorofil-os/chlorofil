/**
 * Selection's controller (spec 03-views §3.3, 05-shell §2.3, plan decisions 157, 201, 222, 229),
 * for every shell: one layout's selection and roving tab stop over its items in display order,
 * and the Cards tree's selection among one parent's rows. The rules are shell-common/selection.ts;
 * this is the session around them (which item holds the tab stop, what a modified click or a key
 * on an item does), so a shell only forwards its pointer and key events and focuses the item it
 * is told to. Every change of the selection is a `ui.selection.set` / `ui.selection.clear` call.
 */
import type { CardId, TreeRow, WorkspaceState } from "@/core";
import { type Controller, createController, follow, type ShellContext } from "./controller";
import { applySelection, type SelectGesture, selectionAfter, treeSelection } from "./selection";
import { siblingRow } from "./tree";

/** What the selection controllers reach: the store they read and the registry they call. */
export type SelectionShell = Pick<ShellContext, "store" | "registry">;

/** A layout's selection state. */
export interface SelectionSnapshot {
  /** The shell selection (`ui.selection`), in selection order; empty for none. */
  readonly selection: readonly CardId[];
  /** The item last given the roving tab stop; it may have left the layout since. */
  readonly active: CardId | undefined;
}

/** What a layout draws for its items `ordered` from a `SelectionSnapshot`. */
export interface SelectionView {
  /** The selected items: the shell selection while all its cards are among `ordered`, else none. */
  readonly selected: readonly CardId[];
  /** The item holding the roving tab stop: the active one while shown, else the first. */
  readonly active: CardId | undefined;
}

/** The modifier keys of a click on an item. */
export interface ItemPress {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** A key pressed on an item (the item itself, not a control inside it). */
export interface ItemKey extends ItemPress {
  readonly key: string;
  readonly altKey: boolean;
}

/**
 * What a key on an item asks of the shell: `focus` the item `id` (↑/↓ moved the tab stop to it),
 * `open` the item (Enter), or nothing more (`handled`). Undefined: the key is not the selection's.
 */
export type ItemKeyOutcome =
  | { readonly kind: "focus"; readonly id: CardId }
  | { readonly kind: "open" }
  | { readonly kind: "handled" }
  | undefined;

export interface SelectionController extends Controller<SelectionSnapshot> {
  /** The item that took focus holds the roving tab stop. */
  readonly setActive: (id: CardId) => void;
  /** Applies `gesture` on `id` among `ordered` (`selectionAfter`). */
  readonly select: (ordered: readonly CardId[], id: CardId, gesture: SelectGesture) => void;
  /**
   * A click on item `id`: Ctrl/Cmd toggles, Shift extends from the anchor; the item takes the tab
   * stop. False for a plain click, which is the shell's (it opens the item). True: the shell
   * cancels the click so the item does not see it.
   */
  readonly press: (ordered: readonly CardId[], id: CardId, press: ItemPress) => boolean;
  /**
   * A key on item `id`: ↑/↓ move the tab stop (Shift+↑/↓ also extend the selection to the item
   * moved to), Space toggles, Enter opens, Escape clears a selection among `ordered`. Alt, Ctrl and
   * Cmd chords are not the selection's.
   */
  readonly key: (ordered: readonly CardId[], id: CardId, key: ItemKey) => ItemKeyOutcome;
}

const NONE: readonly CardId[] = [];

/** The view of `snapshot` for the items `ordered`. */
export function selectionView(
  snapshot: SelectionSnapshot,
  ordered: readonly CardId[],
): SelectionView {
  const { selection, active } = snapshot;
  const selected =
    selection.length > 0 && selection.every((id) => ordered.includes(id)) ? selection : NONE;
  const tab = active !== undefined && ordered.includes(active) ? active : ordered[0];
  return { selected, active: tab };
}

const selectionOf = (state: WorkspaceState): readonly CardId[] => state.ui.selection ?? NONE;

/**
 * A layout's selection controller. While started its snapshot follows `ui.selection`; the intent
 * methods read the store as they run, so they work before `start` too.
 */
export function createSelectionController(shell: SelectionShell): SelectionController {
  const { controller, state } = createController<SelectionSnapshot>(
    { selection: selectionOf(shell.store.getState()), active: undefined },
    (own) =>
      follow(shell.store, selectionOf, (selection) =>
        own.update((current) =>
          current.selection === selection ? current : { ...current, selection },
        ),
      ),
  );

  const setActive = (id: CardId): void =>
    state.update((current) => (current.active === id ? current : { ...current, active: id }));

  const select = (ordered: readonly CardId[], id: CardId, gesture: SelectGesture): void =>
    applySelection(
      shell.registry,
      selectionAfter(selectionOf(shell.store.getState()), ordered, id, gesture),
    );

  return {
    ...controller,
    setActive,
    select,
    press: (ordered, id, { shiftKey, ctrlKey, metaKey }) => {
      if (!(ctrlKey || metaKey || shiftKey)) return false;
      setActive(id);
      select(ordered, id, shiftKey ? "range" : "toggle");
      return true;
    },
    key: (ordered, id, key) => {
      if (key.altKey || key.ctrlKey || key.metaKey) return undefined;
      const step = key.key === "ArrowDown" ? 1 : key.key === "ArrowUp" ? -1 : 0;
      if (step !== 0) {
        const next = ordered[ordered.indexOf(id) + step];
        if (next === undefined) return { kind: "handled" };
        setActive(next);
        if (key.shiftKey) select(ordered, next, "range");
        return { kind: "focus", id: next };
      }
      if (key.shiftKey) return undefined;
      if (key.key === " ") {
        select(ordered, id, "toggle");
        return { kind: "handled" };
      }
      if (key.key === "Enter") return { kind: "open" };
      const view = selectionView(
        { selection: selectionOf(shell.store.getState()), active: id },
        ordered,
      );
      if (key.key === "Escape" && view.selected.length > 0) {
        applySelection(shell.registry, NONE);
        return { kind: "handled" };
      }
      return undefined;
    },
  };
}

/**
 * The Cards tree's selection (spec 05-shell §2.3, decision 157): `gesture` on the row of `id`
 * among the shown `rows` of the same parent (`treeSelection`).
 */
export function selectRow(
  shell: SelectionShell,
  rows: readonly TreeRow[],
  id: CardId,
  gesture: SelectGesture,
): void {
  applySelection(shell.registry, treeSelection(shell.store.getState(), rows, id, gesture));
}

/**
 * Shift+↑/↓ on the tree row `row` (spec 05-shell §2.3): the sibling row `step` away joins the
 * selection, and the row itself first when it was not selected. `moveTo` gives the sibling the
 * tree's tab stop and focus before the range is applied, so the tree redraws with it. Nothing
 * happens without a sibling that way.
 */
export function extendRowSelection(
  shell: SelectionShell,
  rows: readonly TreeRow[],
  row: TreeRow,
  step: -1 | 1,
  moveTo: (id: CardId) => void,
): void {
  const next = siblingRow(rows, row, step);
  if (!next) return;
  if (!selectionOf(shell.store.getState()).includes(row.node.id)) {
    selectRow(shell, rows, row.node.id, "toggle");
  }
  moveTo(next.node.id);
  selectRow(shell, rows, next.node.id, "range");
}
