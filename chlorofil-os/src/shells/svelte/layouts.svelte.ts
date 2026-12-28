/** Svelte bindings for a layout's selection, rows, drop targets and table sort (spec 03-views §3). */
import { onMount } from "svelte";
import type { CardId, CardLayoutOptions, JsonValue, WorkspaceState } from "@/core";
import { controllerStart, controllerState } from "@/bindings/svelte";
import {
  createLayoutDrop,
  type LayoutDropController,
  selectableRow,
  type SelectionEvents,
  selectionEvents,
} from "@/shell-common/layoutEvents";
import { nextTableSort, type TableSort } from "@/shell-common/layouts";
import { createSelectionController, selectionView } from "@/shell-common/selectionController";
import type { SvelteShell } from "./shell";
import { contextMenuHandlers } from "./toolbar.svelte";

/** What a layout's items share for selection and keyboard moves (spec 03-views §3.3). */
export interface LayoutSelection extends SelectionEvents {
  readonly selected: readonly CardId[];
  /** The item holding the roving tab stop. */
  readonly active: CardId | undefined;
  /** The layout's table sort, which `ordered` follows. */
  readonly table: TableSortState;
}

/** Selection in a layout over its items `ordered` in display order. */
export function useLayoutSelection(
  shell: SvelteShell,
  ordered: () => readonly CardId[],
  table: TableSortState,
): LayoutSelection {
  const controller = createSelectionController(shell.context);
  onMount(() => controllerStart(controller));
  const snapshot = controllerState(controller);
  const view = $derived(selectionView(snapshot.current, ordered()));
  return {
    ...selectionEvents(controller, ordered),
    get selected() {
      return view.selected;
    },
    get active() {
      return view.active;
    },
    table,
  };
}

/** A selectable row's events: the card menu's entry points, then the selection's keys. */
export function rowEvents(
  shell: SvelteShell,
  selection: LayoutSelection,
  id: () => CardId,
  open: () => void,
) {
  const menu = contextMenuHandlers(shell, id);
  const row = selectableRow(selection, id, open);
  return {
    ...menu,
    onfocus: row.focus,
    onkeydown: (event: KeyboardEvent) => {
      menu.onkeydown(event);
      row.keydown(event);
    },
  };
}

/** The drop targets of a board or a calendar as attributes to spread. */
interface LayoutDrop extends Pick<LayoutDropController, "dragstart" | "capture" | "end"> {
  readonly target: (key: string, value: JsonValue) => Record<string, unknown>;
}

/** The drop targets of the layout's items (shell-common/layoutEvents.ts `createLayoutDrop`). */
export function useLayoutDrop(
  shell: SvelteShell,
  state: () => WorkspaceState,
  options: () => CardLayoutOptions | undefined,
): LayoutDrop {
  const drop = createLayoutDrop(shell.context, state, options);
  const over = controllerState(drop);
  return {
    ...drop,
    target: (key, value) => {
      const on = drop.target(key, value);
      return {
        "data-drop": over.current === key ? "true" : undefined,
        ondragovercapture: on.dragover,
        ondragleave: on.dragleave,
        ondropcapture: on.drop,
      };
    },
  };
}

/** A layout's table sort (spec 03-views §3.2): `cycle` is a header button's press. */
export interface TableSortState {
  readonly sort: TableSort | null;
  readonly cycle: (key: string) => void;
}

/** The table sort of one layout (shell-common `nextTableSort`). */
export function useTableSort(): TableSortState {
  let sort = $state.raw<TableSort | null>(null);
  return {
    get sort() {
      return sort;
    },
    cycle: (key) => {
      sort = nextTableSort(sort, key);
    },
  };
}
