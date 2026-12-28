/** Solid bindings for a layout's selection, rows, drop targets and table sort (spec 03-views §3). */
import { createMemo, createSignal } from "solid-js";
import type { CardId, CardLayoutOptions, JsonValue, WorkspaceState } from "@/core";
import { useControllerSnapshot, useControllerStart } from "@/bindings/solid";
import {
  createLayoutDrop,
  type LayoutDropController,
  selectableRow,
  type SelectionEvents,
  selectionEvents,
} from "@/shell-common/layoutEvents";
import { nextTableSort, type TableSort } from "@/shell-common/layouts";
import { createSelectionController, selectionView } from "@/shell-common/selectionController";
import type { SolidShell } from "./shell";
import { contextMenuHandlers } from "./toolbar";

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
  shell: SolidShell,
  ordered: () => readonly CardId[],
  table: TableSortState,
): LayoutSelection {
  const controller = createSelectionController(shell.context);
  useControllerStart(controller);
  const snapshot = useControllerSnapshot(controller);
  const view = createMemo(() => selectionView(snapshot(), ordered()));
  return {
    ...selectionEvents(controller, ordered),
    get selected() {
      return view().selected;
    },
    get active() {
      return view().active;
    },
    table,
  };
}

/** A selectable row's events: the card menu's entry points, then the selection's keys. */
export function rowEvents(
  shell: SolidShell,
  selection: LayoutSelection,
  id: () => CardId,
  open: () => void,
) {
  const menu = contextMenuHandlers(shell, id);
  const row = selectableRow(selection, id, open);
  return {
    ...menu,
    "on:focus": row.focus,
    "on:keydown": (event: KeyboardEvent) => {
      menu["on:keydown"](event);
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
  shell: SolidShell,
  state: () => WorkspaceState,
  options: () => CardLayoutOptions | undefined,
): LayoutDrop {
  const drop = createLayoutDrop(shell.context, state, options);
  const over = useControllerSnapshot(drop);
  return {
    ...drop,
    target: (key, value) => {
      const on = drop.target(key, value);
      return {
        get "data-drop"() {
          return over() === key ? "true" : undefined;
        },
        "on:dragover": { capture: true, handleEvent: on.dragover },
        "on:dragleave": on.dragleave,
        "on:drop": { capture: true, handleEvent: on.drop },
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
  const [sort, setSort] = createSignal<TableSort | null>(null);
  return {
    get sort() {
      return sort();
    },
    cycle: (key) => {
      setSort((current) => nextTableSort(current, key));
    },
  };
}
