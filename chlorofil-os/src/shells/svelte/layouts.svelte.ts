/**
 * The Svelte shell's layouts (spec 03-views §3, decision 154), for `CardLayout.svelte` and its
 * layout bodies: selection over a layout's items on the selection controller (spec 03-views §3.3,
 * decision 157) with its key outcomes carried out on the layout's DOM, the drop targets of a
 * board's lanes and a calendar's days (spec 03-views §3.2), a table's sort cycle and a row's
 * events (card menu entry points with the selection's keys). The rules and models are
 * shell-common's (`layouts.ts`, `selection.ts`, `selectionController.ts`), shared with the other
 * shells.
 */
import { onMount } from "svelte";
import {
  type CardId,
  type CardLayoutOptions,
  type JsonValue,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { controllerStart, controllerState } from "@/bindings/svelte";
import { CARD_MIME } from "@/shell-common/cardDrag";
import {
  dropAllowed,
  dropCall,
  type LayoutItem,
  runLayoutCall,
  sortItems,
  type TableColumn,
} from "@/shell-common/layouts";
import { createSelectionController, selectionView } from "@/shell-common/selectionController";
import type { SvelteShell } from "./shell";
import { type ContextMenuHandlers, contextMenuHandlers } from "./toolbar.svelte";

/** What a layout's items share for selection and keyboard moves (spec 03-views §3.3). */
export interface LayoutSelection {
  readonly selected: readonly CardId[];
  /** The item holding the roving tab stop. */
  readonly active: CardId | undefined;
  readonly setActive: (id: CardId) => void;
  /** Ctrl/Cmd-click toggles, Shift-click extends; a plain click is the caller's. True = handled. */
  readonly onItemClick: (event: MouseEvent, id: CardId) => boolean;
  /**
   * ↑/↓ move the tab stop, Shift+↑/↓ extend the selection, Space toggles, Escape clears a
   * selection; `open` runs on Enter. True = handled.
   */
  readonly onItemKey: (event: KeyboardEvent, id: CardId, open: () => void) => boolean;
}

/** The DOM element of item `id` in the layout `root`. */
function itemElement(root: Element | null, id: CardId): HTMLElement | null {
  return root?.querySelector<HTMLElement>(`[data-layout-item="${CSS.escape(id)}"]`) ?? null;
}

/**
 * Selection in a layout over its items `ordered` in display order: the selection controller
 * (started with the component) rendered, its key outcomes carried out on the layout's DOM.
 */
export function useLayoutSelection(
  shell: SvelteShell,
  ordered: () => readonly CardId[],
): LayoutSelection {
  const controller = createSelectionController(shell.context);
  onMount(() => controllerStart(controller));
  const snapshot = controllerState(controller);
  const view = $derived(selectionView(snapshot.current, ordered()));
  return {
    get selected() {
      return view.selected;
    },
    get active() {
      return view.active;
    },
    setActive: controller.setActive,
    onItemClick: (event, id) => {
      if (!controller.press(ordered(), id, event)) return false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
    onItemKey: (event, id, open) => {
      if (event.target !== event.currentTarget) return false;
      const outcome = controller.key(ordered(), id, event);
      if (outcome?.kind === "focus") {
        const item = event.currentTarget instanceof Element ? event.currentTarget : null;
        itemElement(item?.closest("[data-layout]") ?? null, outcome.id)?.focus();
      } else if (outcome?.kind === "open") {
        open();
      }
      return outcome !== undefined;
    },
  };
}

/** A selectable row's event attributes. */
export interface RowEvents extends ContextMenuHandlers {
  readonly onfocus: (event: FocusEvent) => void;
}

/**
 * The events of a selectable row (a `list` row, a leaf row, a table row): the card menu's entry
 * points, the selection's keys after them (Enter opens with `open`), and its tab stop on focus.
 */
export function rowEvents(
  shell: SvelteShell,
  selection: LayoutSelection,
  id: () => CardId,
  open: () => void,
): RowEvents {
  const menu = contextMenuHandlers(shell, id);
  return {
    ...menu,
    onfocus: (event: FocusEvent) => {
      if (event.target === event.currentTarget) selection.setActive(id());
    },
    onkeydown: (event: KeyboardEvent) => {
      menu.onkeydown(event);
      if (event.defaultPrevented) return;
      if (selection.onItemKey(event, id(), open)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}

/** A drop target's attributes and event attributes for a lane value or a day. */
export type DropTargetAttrs = Record<string, unknown>;

/** The drop targets of a board or a calendar (spec 03-views §3.2). */
export interface LayoutDrop {
  /** A drag starts on item `id` (a calendar item). */
  readonly start: (event: DragEvent, id: CardId) => void;
  /** A drag starts inside the layout: the item under it is the dragged card (a board's tile). */
  readonly capture: (event: DragEvent) => void;
  /** The target of lane or day `key`, whose drop sets `value`. */
  readonly target: (key: string, value: JsonValue) => DropTargetAttrs;
  readonly end: () => void;
}

/**
 * The drop targets of the layout's items in `state` with `options`: a target over which the
 * dragged card may drop (`dropAllowed`, the type's `dropAction` with `{ value }`) is
 * `data-drop="true"`; a drop is one registry call (`dropCall`), a refusal posts a notice.
 */
export function useLayoutDrop(
  shell: SvelteShell,
  state: () => WorkspaceState,
  options: () => CardLayoutOptions | undefined,
): LayoutDrop {
  const { registry, config } = shell.context;
  let dragged: CardId | null = null;
  let over = $state<string | null>(null);
  const idOf = (event: DragEvent): string | null => {
    if (dragged !== null) return dragged;
    const data = event.dataTransfer?.getData(CARD_MIME);
    return data === undefined || data === "" ? null : data;
  };
  return {
    start: (event, id) => {
      dragged = id;
      event.dataTransfer?.setData(CARD_MIME, id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    },
    capture: (event) => {
      const item =
        event.target instanceof Element ? event.target.closest("[data-layout-item]") : null;
      const id = item?.getAttribute("data-layout-item");
      if (id) dragged = id;
    },
    target: (key, value) => ({
      "data-drop": over === key ? "true" : undefined,
      ondragovercapture: (event: DragEvent) => {
        const id = idOf(event);
        if (!id) return;
        event.stopPropagation();
        if (dropAllowed(registry, state(), id, options(), value)) {
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
          over = key;
        } else if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "none";
        }
      },
      ondragleave: (event: DragEvent) => {
        const target = event.currentTarget;
        const next = event.relatedTarget;
        if (!(target instanceof Node && next instanceof Node && target.contains(next))) {
          if (over === key) over = null;
        }
      },
      ondropcapture: (event: DragEvent) => {
        const id = idOf(event);
        dragged = null;
        over = null;
        if (!id) return;
        event.preventDefault();
        event.stopPropagation();
        const now = state();
        const node = selectNode(now.tree, id);
        const call = node && dropCall({ id, node }, options(), value);
        if (call) void runLayoutCall(registry, config.strings, call);
      },
    }),
    end: () => {
      dragged = null;
      over = null;
    },
  };
}

/** A table's sort: by which column, which way. */
export interface TableSort {
  readonly key: string;
  readonly dir: "asc" | "desc";
}

/** A table's sort state and its rows in it. */
export interface TableSortState {
  readonly sort: TableSort | null;
  readonly rows: readonly LayoutItem[];
  readonly cycle: (key: string) => void;
}

/**
 * A table's rows in its sort (spec 03-views §3.2): a header button cycles its column ascending,
 * descending, then the source's order.
 */
export function useTableSort(
  state: () => WorkspaceState,
  items: () => readonly LayoutItem[],
  columns: () => readonly TableColumn[],
): TableSortState {
  let sort = $state.raw<TableSort | null>(null);
  const rows = $derived.by(() => {
    const current = sort;
    const column = current ? columns().find((c) => c.key === current.key) : undefined;
    return current && column ? sortItems(state(), items(), column, current.dir) : items();
  });
  return {
    get sort() {
      return sort;
    },
    get rows() {
      return rows;
    },
    cycle: (key) => {
      const current = sort;
      sort =
        current?.key !== key
          ? { key, dir: "asc" }
          : current.dir === "asc"
            ? { key, dir: "desc" }
            : null;
    },
  };
}
