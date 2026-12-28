/**
 * The card picker (spec 05-shell §4.5, §4.9, 04-facts-query §6) on the rules of picker.ts: the
 * mode, the filter, the rows with their refusals, the active and the lit row, and choosing one.
 */
import { type CardId, type IconRef, selectLocation } from "@/core";
import { callUi, type Controller, createController, follow, type ShellContext } from "./controller";
import { typeIconRef } from "./icons";
import {
  filterPickerRows,
  nextEnabled,
  pickerCall,
  pickerKeyTarget,
  pickerLit,
  type PickerMode,
  pickerReasons,
  pickerRows,
  pickerTitle,
} from "./picker";
import { resultText } from "./strings";
import type { PickerRequest } from "./tools/ui";

/** One row as the picker draws it. */
export interface PickerRowView {
  readonly id: CardId;
  readonly title: string;
  readonly icon: IconRef;
  /** The row's accessible name: "<title> in <location>" (the root has none). */
  readonly label: string;
  /** Its location, shown beside the title while the filter narrows the list; "" otherwise. */
  readonly location: string;
  /** Left padding in px: 12 plus 16 per depth while not filtered. */
  readonly indent: number;
  /** Why it cannot be chosen, or null. */
  readonly reason: string | null;
}

export interface PickerSnapshot {
  readonly mode: PickerMode;
  readonly query: string;
  /** Why the last choice was refused; "" without one. */
  readonly error: string;
  readonly title: string;
  readonly rows: readonly PickerRowView[];
  /** The index in `rows` that Enter chooses. */
  readonly active: number;
  /** The index of the one lit row: the hovered one, else the active one. */
  readonly lit: number;
}

export interface PickerController extends Controller<PickerSnapshot> {
  readonly setMode: (mode: PickerMode) => void;
  /**
   * An arrow key on the Move / Copy toggle switches to the other mode and returns it; else null.
   */
  readonly modeKey: (key: string) => PickerMode | null;
  readonly setQuery: (text: string) => void;
  /** The pointer over row `index` (null: off the list): lit, and active when enabled. */
  readonly hover: (index: number | null) => void;
  /** A click on row `index`: active when enabled, then chosen. */
  readonly click: (index: number) => void;
  /**
   * A key in the filter: arrows, Home and End move over enabled rows (returns the row to show),
   * Enter chooses the active row; `handled` when the key was one of them.
   */
  readonly key: (key: string) => { readonly handled: boolean; readonly shown?: number };
}

/** The picker for `request`; `close` runs once a row was chosen. */
export function createPickerController(
  shell: Pick<ShellContext, "store" | "registry" | "config">,
  request: PickerRequest,
  close: () => void,
): PickerController {
  const { store, registry, config } = shell;
  const { strings } = config;
  let { tree } = store.getState();
  let hovered: number | null = null;
  let picked: CardId | null = null;

  const listed = (mode: PickerMode, query: string): Pick<PickerSnapshot, "title" | "rows"> => {
    const needle = query.trim().toLowerCase();
    const rows = filterPickerRows(pickerRows(tree), needle);
    const reasons = pickerReasons(registry, strings, tree, request, mode, rows);
    return {
      title: pickerTitle(strings, tree, request, mode),
      rows: rows.map(({ node, depth }, i) => {
        const location = selectLocation(tree, node.id);
        return {
          id: node.id,
          title: node.title,
          icon: typeIconRef(node),
          label: location ? `${node.title} ${strings.pickerRowIn} ${location}` : node.title,
          location: needle ? location : "",
          indent: 12 + (needle ? 0 : depth * 16),
          reason: reasons[i] ?? null,
        };
      }),
    };
  };
  const reasonsOf = (rows: readonly PickerRowView[]) => rows.map((row) => row.reason);
  const placed = (now: Omit<PickerSnapshot, "active" | "lit">): PickerSnapshot => {
    const at = now.rows.findIndex((row) => row.id === picked && row.reason === null);
    const active = at >= 0 ? at : nextEnabled(reasonsOf(now.rows), 0, 1, 0);
    return { ...now, active, lit: pickerLit(active, hovered) };
  };

  const { controller, state } = createController<PickerSnapshot>(
    placed({ mode: request.mode, query: "", error: "", ...listed(request.mode, "") }),
    () =>
      follow(
        store,
        (now) => now.tree,
        (next) => {
          if (next === tree) return;
          tree = next;
          state.update((now) => placed({ ...now, ...listed(now.mode, now.query) }));
        },
      ),
  );

  const setMode = (mode: PickerMode) =>
    state.update((now) => placed({ ...now, mode, error: "", ...listed(mode, now.query) }));
  const choose = (index: number) => {
    const { rows, mode } = state.get();
    const row = rows[index];
    if (!row) return;
    const fail = (error: string) => state.update((now) => ({ ...now, error }));
    if (row.reason) {
      fail(row.reason);
      return;
    }
    const { tool, args } = pickerCall(request, mode, row.id);
    void callUi(shell, tool, args).then((result) => {
      if (result.isError) fail(resultText(strings, result) ?? "");
      else close();
    });
  };
  const point = (index: number) => {
    const row = state.get().rows[index];
    if (row?.reason === null) picked = row.id;
    state.update(placed);
  };

  return {
    ...controller,
    setMode,
    modeKey: (key) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return null;
      const next = state.get().mode === "move" ? "copy" : "move";
      setMode(next);
      return next;
    },
    setQuery: (query) => {
      picked = null;
      state.update((now) => placed({ ...now, query, error: "", ...listed(now.mode, query) }));
    },
    hover: (index) => {
      if (index === hovered) return;
      hovered = index;
      if (index === null) state.update(placed);
      else point(index);
    },
    click: (index) => {
      point(index);
      choose(index);
    },
    key: (key) => {
      const { rows, active } = state.get();
      const target = pickerKeyTarget(reasonsOf(rows), active, key);
      if (target !== undefined) {
        const row = rows[target];
        if (row) {
          picked = row.id;
          hovered = null;
          state.update((now) => placed({ ...now, error: "" }));
        }
        return { handled: true, shown: target };
      }
      if (key !== "Enter") return { handled: false };
      choose(active);
      return { handled: true };
    },
  };
}
