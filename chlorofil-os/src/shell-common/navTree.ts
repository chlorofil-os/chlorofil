/** One navigation panel tree (spec 05-shell §2.3; WAI-ARIA APG tree view): its rows and events. */
import {
  type CardId,
  type CardNode,
  type IconRef,
  type PanelSection,
  selectHomePath,
  selectInBin,
  selectSummary,
  type TreeRow,
} from "@/core";
import { isContextMenuKey, keepsNativeContextMenu } from "@/lib/dom";
import { cardMotion } from "./cardMotion";
import { treeRow } from "./classes";
import { callUi, type Stop } from "./controller";
import { typeIconRef } from "./icons";
import type { PressPoint } from "./menuController";
import type { NativeShell } from "./nativeShell";
import { extendRowSelection, selectRow } from "./selectionController";
import { binLabel, tabbableRowId, treeKeyAction, treeRowIndent } from "./tree";
import { treeLongPress } from "./treeLongPress";
import { badgeOf } from "./typeEntries";

/** One tree row as a shell draws it. */
export interface NavRow {
  readonly row: TreeRow;
  readonly id: CardId;
  readonly title: string;
  /** The home path, the row's tooltip. */
  readonly homePath: string;
  /** "In trash" / "Archived" on a pinned card in a bin, else undefined. */
  readonly inBin: string | undefined;
  readonly current: "page" | undefined;
  readonly tabindex: 0 | -1;
  readonly expanded: "true" | "false" | undefined;
  readonly selected: "true" | "false" | undefined;
  /** The chevron toggles the row (Cards, a container below the root). */
  readonly toggles: boolean;
  readonly open: boolean;
  readonly icon: IconRef;
  readonly badge: ReturnType<typeof badgeOf>;
  readonly className: string;
  readonly indent: string;
}

/** What a tree's rows are drawn from besides the rows. */
interface NavTreeNow {
  readonly tree: CardNode;
  readonly focusId: CardId;
  /** The row that last had the tab stop. */
  readonly activeId: CardId;
  /** The selected cards; read in a `multiselect` tree only. */
  readonly selection: readonly CardId[] | undefined;
}

interface NavTreeOptions {
  readonly section: PanelSection;
  readonly rows: () => readonly TreeRow[];
  /** The tree's element, null while it is not rendered. */
  readonly list: () => HTMLElement | null | undefined;
  /** Gives row `id` the tab stop. */
  readonly setActive: (id: CardId) => void;
  readonly activate: (id: CardId) => void;
  /**
   * Resolves once the shell has rendered: a moved pin is then focused again. Without it, that is on
   * the next frame.
   */
  readonly rendered?: () => Promise<unknown>;
}

export interface NavTree {
  /** Cards: rows toggle, and are selected among one parent's rows (decision 157). */
  readonly multiselect: boolean;
  readonly view: (now: NavTreeNow) => readonly NavRow[];
  /** Scrolls row `id` into view. */
  readonly reveal: (id: CardId) => void;
  /** Animates the rows' moves on `list` and opens their menus on a long-press. */
  readonly attach: (list: HTMLElement) => Stop;
  readonly click: (event: MouseEvent, id: CardId) => void;
  readonly keydown: (event: KeyboardEvent, id: CardId) => void;
  /** A right-click on a row: its card menu at the pointer. */
  readonly contextmenu: (event: MouseEvent, id: CardId) => void;
  readonly chevron: (event: MouseEvent, id: CardId) => void;
  /** A click on a row's hover `⋮`: its card menu, the row as opener. */
  readonly dots: (event: MouseEvent, id: CardId) => void;
}

const flag = (value: boolean | undefined) =>
  value === undefined ? undefined : value ? "true" : "false";

/**
 * The tree of `section`. A handled plain key is consumed (spec 05-shell §2.4 rule 1); other chords
 * are left to the shell.
 */
export function createNavTree(
  shell: Pick<NativeShell, "context" | "actions">,
  options: NavTreeOptions,
): NavTree {
  const { context, actions } = shell;
  const { rows, setActive, activate, rendered } = options;
  const multiselect = options.section === "cards";
  const pinned = options.section === "pinned";
  const rowOf = (id: CardId) => rows().find((r) => r.node.id === id);
  const rowElement = (id: CardId) =>
    options.list()?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`);
  const toggle = (id: CardId, expanded: boolean) =>
    void callUi(context, "ui.tree.setExpanded", { cardId: id, expanded });
  const moveTo = (id: CardId | undefined) => {
    if (id === undefined) return;
    setActive(id);
    rowElement(id)?.focus();
  };
  const movePin = (id: CardId, index: number) => {
    const moved = index >= 0 ? callUi(context, "ui.pins.move", { cardId: id, index }) : undefined;
    const refocus = () => rowElement(id)?.focus();
    if (!rendered) requestAnimationFrame(refocus);
    else void moved?.then(() => rendered()).then(refocus);
  };
  const openMenu = (opener: HTMLElement, id: CardId, at?: PressPoint) =>
    actions.openMenu({
      cardId: id,
      opener,
      trigger: "context",
      ...(pinned ? { pinned } : {}),
      ...(at ? { at } : {}),
    });
  const consume = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return {
    multiselect,
    view: ({ tree, focusId, activeId, selection }) => {
      const { inTrash, inArchive } = context.config.strings;
      const shown = rows();
      const tabbable = tabbableRowId(shown, tree, activeId);
      return shown.map((row) => {
        const { node, level, expanded, parentId } = row;
        const { id, title } = node;
        const current = id === focusId;
        const selected = multiselect ? (selection?.includes(id) ?? false) : undefined;
        return {
          row,
          id,
          title,
          homePath: selectHomePath(tree, id),
          inBin: pinned ? binLabel(selectInBin(tree, id), inTrash, inArchive) : undefined,
          current: current ? "page" : undefined,
          tabindex: id === tabbable ? 0 : -1,
          expanded: flag(expanded),
          selected: flag(selected),
          toggles: multiselect && expanded !== undefined && parentId !== undefined,
          open: expanded ?? false,
          icon: typeIconRef(node),
          badge: badgeOf(selectSummary(tree, id)),
          className: treeRow(current, selected),
          indent: `${String(treeRowIndent(level))}px`,
        };
      });
    },
    reveal: (id) => rowElement(id)?.scrollIntoView({ block: "nearest" }),
    attach: (list) => {
      const stopMotion = cardMotion(list);
      const stopPress = treeLongPress(list, openMenu);
      return () => {
        stopMotion();
        stopPress();
      };
    },
    click: (event, id) => {
      const modified = event.ctrlKey || event.metaKey || event.shiftKey;
      if (multiselect && modified && rowOf(id)?.parentId !== undefined) {
        event.preventDefault();
        selectRow(context, rows(), id, event.shiftKey ? "range" : "toggle");
      } else activate(id);
    },
    keydown: (event, id) => {
      const row = rowOf(id);
      if (!row) return;
      const { key, altKey, shiftKey, currentTarget } = event;
      if (isContextMenuKey(event) && currentTarget instanceof HTMLElement) {
        consume(event);
        openMenu(currentTarget, id);
        return;
      }
      if (event.ctrlKey || event.metaKey) return;
      const step = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : undefined;
      if (pinned && altKey && shiftKey) {
        if (!step) return;
        movePin(id, rows().indexOf(row) + step);
      } else if (multiselect && shiftKey && !altKey && step) {
        extendRowSelection(context, rows(), row, step, moveTo);
      } else if (altKey || shiftKey) {
        return;
      } else {
        const action = treeKeyAction(rows(), row, key, multiselect);
        if (!action) return;
        if (action.kind === "move") moveTo(action.id);
        else if (action.kind === "toggle") toggle(action.id, action.expanded);
        else if (action.kind === "select") selectRow(context, rows(), action.id, "toggle");
        else activate(action.id);
      }
      consume(event);
    },
    contextmenu: (event, id) => {
      const opener = event.currentTarget;
      if (keepsNativeContextMenu(event.target) || !(opener instanceof HTMLElement)) return;
      consume(event);
      openMenu(
        opener,
        id,
        event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined,
      );
    },
    chevron: (event, id) => {
      event.stopPropagation();
      const expanded = rowOf(id)?.expanded;
      if (expanded !== undefined) toggle(id, !expanded);
    },
    dots: (event, id) => {
      event.stopPropagation();
      const row = rowElement(id);
      if (row) openMenu(row, id);
    },
  };
}
