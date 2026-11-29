/**
 * The Vue shell's card picker (spec 05-shell §4.5, §4.9, 04-facts-query §6), for `CardPicker.vue`,
 * as the React shell's `MovePicker`: the mode (the Move / Copy toggle, none in link mode), the
 * filter, the rows (shell-common/picker.ts: the tree indented, or the titles matching the filter
 * flat with their location) with each row's refusal, the active and the lit row (`pickerLit`), the
 * title, the keys that skip disabled rows, and choosing a row (the mode's registry call with caller
 * `ui`; a refusal goes to the dialog's live line, success closes it). The rules are shell-common's.
 */
import { computed, type ComputedRef, type Ref, ref } from "vue";
import { type CardId, type IconRef, selectLocation } from "@/core";
import { useWorkspace } from "@/bindings/vue";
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
import type { VueShell } from "./shell";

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
  readonly mode: Readonly<Ref<PickerMode>>;
  readonly query: Readonly<Ref<string>>;
  readonly error: Readonly<Ref<string>>;
  readonly title: ComputedRef<string>;
  readonly rows: ComputedRef<readonly PickerRowView[]>;
  readonly active: ComputedRef<number>;
  readonly lit: ComputedRef<number>;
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
export function usePicker(shell: VueShell, request: PickerRequest, close: () => void): PickerState {
  const { context } = shell;
  const { registry, config } = context;
  const { strings } = config;
  const tree = useWorkspace(context.store, (state) => state.tree);
  const mode = ref<PickerMode>(request.mode);
  const query = ref("");
  const error = ref("");
  const hovered = ref<number | null>(null);
  const picked = ref<CardId | null>(null);
  const all = computed(() => pickerRows(tree.value));
  const needle = computed(() => query.value.trim().toLowerCase());
  const filtered = computed(() => filterPickerRows(all.value, needle.value));
  const reasons = computed(() =>
    pickerReasons(registry, strings, tree.value, request, mode.value, filtered.value),
  );
  const active = computed(() => {
    const at = filtered.value.findIndex((r) => r.node.id === picked.value);
    return at >= 0 && reasons.value[at] === null ? at : nextEnabled(reasons.value, 0, 1, 0);
  });
  const rows = computed<readonly PickerRowView[]>(() =>
    filtered.value.map(({ node, depth }, i) => {
      const location = selectLocation(tree.value, node.id);
      return {
        id: node.id,
        title: node.title,
        icon: typeIconRef(node),
        label: location ? `${node.title} ${strings.pickerRowIn} ${location}` : node.title,
        location: needle.value ? location : "",
        indent: 12 + (needle.value ? 0 : depth * 16),
        reason: reasons.value[i] ?? null,
      };
    }),
  );

  const choose = (index: number) => {
    const row = filtered.value[index];
    const reason = reasons.value[index];
    if (!row) return;
    if (reason) {
      error.value = reason;
      return;
    }
    const { tool, args } = pickerCall(request, mode.value, row.node.id);
    void callUi(context, tool, args).then((result) => {
      if (result.isError) error.value = resultText(strings, result) ?? "";
      else close();
    });
  };
  const show = (index: number) => {
    const row = filtered.value[index];
    if (!row) return;
    picked.value = row.node.id;
    hovered.value = null;
    error.value = "";
  };
  const setMode = (next: PickerMode) => {
    mode.value = next;
    error.value = "";
  };

  return {
    mode,
    query,
    error,
    title: computed(() => pickerTitle(strings, tree.value, request, mode.value)),
    rows,
    active,
    lit: computed(() => pickerLit(active.value, hovered.value)),
    setMode,
    modeKey: (key) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return null;
      const next = mode.value === "move" ? "copy" : "move";
      setMode(next);
      return next;
    },
    setQuery: (text) => {
      query.value = text;
      picked.value = null;
      error.value = "";
    },
    hover: (index) => {
      if (index === null || hovered.value === index) {
        hovered.value = index;
        return;
      }
      hovered.value = index;
      const row = filtered.value[index];
      if (row && reasons.value[index] === null) picked.value = row.node.id;
    },
    click: (index) => {
      const row = filtered.value[index];
      if (row && reasons.value[index] === null) picked.value = row.node.id;
      choose(index);
    },
    key: (key) => {
      const target = pickerKeyTarget(reasons.value, active.value, key);
      if (target !== undefined) {
        show(target);
        return { handled: true, shown: target };
      }
      if (key === "Enter") {
        choose(active.value);
        return { handled: true };
      }
      return { handled: false };
    },
  };
}
