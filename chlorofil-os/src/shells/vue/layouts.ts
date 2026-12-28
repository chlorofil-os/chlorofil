/** Vue bindings for a layout's selection, rows, drop targets and table sort (spec 03-views §3). */
import { computed, type ComputedRef, type Ref, shallowRef } from "vue";
import type { CardId, CardLayoutOptions, JsonValue, WorkspaceState } from "@/core";
import { useControllerSnapshot, useControllerStart } from "@/bindings/vue";
import {
  createLayoutDrop,
  type LayoutDropController,
  selectableRow,
  type SelectionEvents,
  selectionEvents,
} from "@/shell-common/layoutEvents";
import { nextTableSort, type TableSort } from "@/shell-common/layouts";
import { createSelectionController, selectionView } from "@/shell-common/selectionController";
import type { VueShell } from "./shell";
import { contextMenuHandlers } from "./toolbar";

/** What a layout's items share for selection and keyboard moves (spec 03-views §3.3). */
export interface LayoutSelection extends SelectionEvents {
  readonly selected: ComputedRef<readonly CardId[]>;
  /** The item holding the roving tab stop. */
  readonly active: ComputedRef<CardId | undefined>;
  /** The layout's table sort, which `ordered` follows. */
  readonly table: TableSortState;
}

/** Selection in a layout over its items `ordered` in display order. */
export function useLayoutSelection(
  shell: VueShell,
  ordered: () => readonly CardId[],
  table: TableSortState,
): LayoutSelection {
  const controller = createSelectionController(shell.context);
  useControllerStart(controller);
  const snapshot = useControllerSnapshot(controller);
  const view = computed(() => selectionView(snapshot.value, ordered()));
  return {
    ...selectionEvents(controller, ordered),
    selected: computed(() => view.value.selected),
    active: computed(() => view.value.active),
    table,
  };
}

/** A selectable row's events: the card menu's entry points, then the selection's keys. */
export function useRowEvents(
  shell: VueShell,
  selection: LayoutSelection,
  id: () => CardId,
  open: () => void,
) {
  const menu = contextMenuHandlers(shell, id);
  const row = selectableRow(selection, id, open);
  return {
    ...menu,
    onFocus: row.focus,
    onKeydown: (event: KeyboardEvent) => {
      menu.onKeydown(event);
      row.keydown(event);
    },
  };
}

/** The drop targets of a board or a calendar as attributes to bind. */
interface LayoutDrop extends Pick<LayoutDropController, "dragstart" | "capture" | "end"> {
  readonly target: (key: string, value: JsonValue) => Record<string, unknown>;
}

/** The drop targets of the layout's items (shell-common/layoutEvents.ts `createLayoutDrop`). */
export function useLayoutDrop(
  shell: VueShell,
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
        "data-drop": over.value === key ? "true" : undefined,
        onDragoverCapture: on.dragover,
        onDragleave: on.dragleave,
        onDropCapture: on.drop,
      };
    },
  };
}

/** A layout's table sort (spec 03-views §3.2): `cycle` is a header button's press. */
export interface TableSortState {
  readonly sort: Readonly<Ref<TableSort | null>>;
  readonly cycle: (key: string) => void;
}

/** The table sort of one layout (shell-common `nextTableSort`). */
export function useTableSort(): TableSortState {
  const sort = shallowRef<TableSort | null>(null);
  return {
    sort,
    cycle: (key) => {
      sort.value = nextTableSort(sort.value, key);
    },
  };
}
