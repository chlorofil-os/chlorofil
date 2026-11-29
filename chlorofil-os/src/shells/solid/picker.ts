/**
 * The Solid shell's card picker (spec 05-shell §4.5, §4.9, 04-facts-query §6), for
 * `CardPicker.tsx`, as the React shell's `MovePicker`: the mode (the Move / Copy toggle, none in
 * link mode), the filter, the rows (shell-common/picker.ts: the tree indented, or the titles
 * matching the filter flat with their location) with each row's refusal, the active and the lit row
 * (`pickerLit`), the title, the keys that skip disabled rows, and choosing a row (the mode's
 * registry call with caller `ui`; a refusal goes to the dialog's live line, success closes it). The
 * rules are shell-common's.
 */
import { type Accessor, createMemo, createSignal } from "solid-js";
import { type CardId, type IconRef, selectLocation } from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { callUi } from "@/shell-common/controller";
import { typeIconRef } from "@/shell-common/icons";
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
} from "@/shell-common/picker";
import { resultText } from "@/shell-common/strings";
import type { PickerRequest } from "@/shell-common/tools/ui";
import type { SolidShell } from "./shell";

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

/** The picker's state. */
export interface PickerState {
  readonly mode: Accessor<PickerMode>;
  readonly query: Accessor<string>;
  readonly error: Accessor<string>;
  readonly title: Accessor<string>;
  readonly rows: Accessor<readonly PickerRowView[]>;
  readonly active: Accessor<number>;
  readonly lit: Accessor<number>;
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

/** The picker for `request`; `close` closes its slot. */
export function usePicker(
  shell: SolidShell,
  request: PickerRequest,
  close: () => void,
): PickerState {
  const { context } = shell;
  const { registry, config } = context;
  const { strings } = config;
  const tree = useWorkspace(context.store, (state) => state.tree);
  const [mode, setModeValue] = createSignal<PickerMode>(request.mode);
  const [query, setQueryValue] = createSignal("");
  const [error, setError] = createSignal("");
  const [hovered, setHovered] = createSignal<number | null>(null);
  const [picked, setPicked] = createSignal<CardId | null>(null);
  const all = createMemo(() => pickerRows(tree()));
  const needle = createMemo(() => query().trim().toLowerCase());
  const filtered = createMemo(() => filterPickerRows(all(), needle()));
  const reasons = createMemo(() =>
    pickerReasons(registry, strings, tree(), request, mode(), filtered()),
  );
  const active = createMemo(() => {
    const at = filtered().findIndex((r) => r.node.id === picked());
    return at >= 0 && reasons()[at] === null ? at : nextEnabled(reasons(), 0, 1, 0);
  });
  const rows = createMemo<readonly PickerRowView[]>(() =>
    filtered().map(({ node, depth }, i) => {
      const location = selectLocation(tree(), node.id);
      return {
        id: node.id,
        title: node.title,
        icon: typeIconRef(node),
        label: location ? `${node.title} ${strings.pickerRowIn} ${location}` : node.title,
        location: needle() ? location : "",
        indent: 12 + (needle() ? 0 : depth * 16),
        reason: reasons()[i] ?? null,
      };
    }),
  );

  const choose = (index: number) => {
    const row = filtered()[index];
    const reason = reasons()[index];
    if (!row) return;
    if (reason) {
      setError(reason);
      return;
    }
    const { tool, args } = pickerCall(request, mode(), row.node.id);
    void callUi(context, tool, args).then((result) => {
      if (result.isError) setError(resultText(strings, result) ?? "");
      else close();
    });
  };
  const show = (index: number) => {
    const row = filtered()[index];
    if (!row) return;
    setPicked(row.node.id);
    setHovered(null);
    setError("");
  };
  const setMode = (next: PickerMode) => {
    setModeValue(next);
    setError("");
  };

  return {
    mode,
    query,
    error,
    title: createMemo(() => pickerTitle(strings, tree(), request, mode())),
    rows,
    active,
    lit: createMemo(() => pickerLit(active(), hovered())),
    setMode,
    modeKey: (key) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return null;
      const next = mode() === "move" ? "copy" : "move";
      setMode(next);
      return next;
    },
    setQuery: (text) => {
      setQueryValue(text);
      setPicked(null);
      setError("");
    },
    hover: (index) => {
      if (index === null || hovered() === index) {
        setHovered(index);
        return;
      }
      setHovered(index);
      const row = filtered()[index];
      if (row && reasons()[index] === null) setPicked(row.node.id);
    },
    click: (index) => {
      const row = filtered()[index];
      if (row && reasons()[index] === null) setPicked(row.node.id);
      choose(index);
    },
    key: (key) => {
      const target = pickerKeyTarget(reasons(), active(), key);
      if (target !== undefined) {
        show(target);
        return { handled: true, shown: target };
      }
      if (key === "Enter") {
        choose(active());
        return { handled: true };
      }
      return { handled: false };
    },
  };
}
