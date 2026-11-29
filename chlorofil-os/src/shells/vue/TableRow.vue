<script setup lang="ts">
/**
 * One row of the `table` layout (spec 03-views §3.1, §3.2), as the React shell's `TableRow`: a
 * selectable row (`data-layout-item`, a shell frame `data-chlorofil-card`, the roving tab stop)
 * with a cell per column (`data-cell`): the title cell its Open button and summary badge, a cell
 * with an editor (`cellEditor`) an inline `CellInput` whose commit is one registry call (a refusal
 * posts a notice), a bin's fact columns (decision 198) and the rest read-only text. The card menu
 * opens from right-click, Shift+F10 and long-press.
 */
import { computed, type PropType } from "vue";
import { type JsonValue, selectReadOnly, type WorkspaceState } from "@/core";
import { useWorkspace } from "@/bindings/vue";
import { binFactText } from "@/shell-common/binFacts";
import { layoutRowTitle, layoutTableRow, layoutTd } from "@/shell-common/classes";
import {
  type CellEditor,
  cellCall,
  cellEditor,
  type LayoutItem,
  layoutValue,
  runLayoutCall,
  type TableColumn,
  valueText,
} from "@/shell-common/layouts";
import { fill } from "@/shell-common/strings";
import { type LayoutSelection, useRowEvents } from "./layouts";
import type { VueShell } from "./shell";
import { useToolRevision } from "./toolbar";
import CellInput from "./CellInput.vue";
import SummaryBadge from "./SummaryBadge.vue";

/** One cell as the template draws it. */
interface Cell {
  readonly key: string;
  readonly kind: "bin" | "title" | "editor" | "text";
  readonly bin?: string;
  readonly text: string;
  readonly value?: JsonValue | undefined;
  readonly editor?: CellEditor;
  readonly label: string;
}

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  item: { type: Object as PropType<LayoutItem>, required: true },
  columns: { type: Array as PropType<readonly TableColumn[]>, required: true },
  selection: { type: Object as PropType<LayoutSelection>, required: true },
});
const { registry, config } = props.shell.context;
const id = props.item.id;
const readOnly = useWorkspace(props.shell.context.store, (state) => selectReadOnly(state, id));
const revision = useToolRevision(props.shell);
const open = () => props.shell.actions.focus(props.item.id);
const events = useRowEvents(props.shell, props.selection, () => props.item.id, open);
const selected = computed(() => props.selection.selected.value.includes(props.item.id));
const tabbable = computed(() => props.selection.active.value === props.item.id);
const cells = computed(() => {
  void revision.value;
  const { state, item } = props;
  return props.columns.map((c): Cell => {
    if (c.bin) {
      return {
        key: c.key,
        kind: "bin",
        bin: c.bin,
        text: item.bin ? binFactText(item.bin.item, c.bin) : "",
        label: c.label,
      };
    }
    const { ref } = c.column;
    const value = layoutValue(state, item, ref);
    if ("meta" in ref && ref.meta === "title") {
      return { key: c.key, kind: "title", text: item.read.meta.title, label: c.label };
    }
    const editor = cellEditor(registry, state, item, c.column, readOnly.value);
    return editor
      ? {
          key: c.key,
          kind: "editor",
          text: "",
          value,
          editor,
          label: fill(config.strings.layoutEditCell, {
            column: c.label,
            title: item.read.meta.title,
          }),
        }
      : { key: c.key, kind: "text", text: valueText(state, value), label: c.label };
  });
});
const onTitle = (event: MouseEvent) => {
  event.stopPropagation();
  open();
};
const commit = (editor: CellEditor, value: JsonValue | undefined) =>
  void runLayoutCall(registry, config.strings, cellCall(editor, props.item, value));
</script>

<template>
  <tr
    :aria-selected="selected ? 'true' : 'false'"
    :data-layout-item="item.id"
    :data-chlorofil-card="item.id"
    :tabindex="tabbable ? 0 : -1"
    :class="layoutTableRow(selected)"
    v-bind="events"
  >
    <td
      v-for="cell in cells"
      :key="cell.key"
      :data-cell="cell.key"
      :data-bin-fact="cell.bin"
      :class="layoutTd"
    >
      <span v-if="cell.kind === 'title'" class="flex min-w-0 items-center gap-2">
        <button type="button" tabindex="-1" :class="layoutRowTitle" @click="onTitle">
          {{ cell.text }}
        </button>
        <SummaryBadge :summary="item.read.summary" />
      </span>
      <CellInput
        v-else-if="cell.kind === 'editor' && cell.editor"
        :editor="cell.editor"
        :value="cell.value"
        :label="cell.label"
        @commit="(next) => cell.editor && commit(cell.editor, next)"
      />
      <span v-else class="text-sm">{{ cell.text }}</span>
    </td>
  </tr>
</template>
