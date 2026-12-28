<script setup lang="ts">
/**
 * A table cell's inline editor (spec 03-views §3.2), as the React shell's `CellInput`: a checkbox
 * or a select commits on change, a text or number input on Enter or blur (Escape drops the draft);
 * only a value that differs from the cell's is committed. A checkbox and a select show the cell's
 * value again until the commit changes it, so a refused one leaves nothing behind. Keys and clicks
 * stay in the cell.
 */
import { computed, type PropType, shallowRef } from "vue";
import type { JsonValue } from "@/core";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { type CellEditor, editorValue, textOf } from "@/shell-common/layouts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";

const props = defineProps({
  editor: { type: Object as PropType<CellEditor>, required: true },
  value: { type: null, default: undefined },
  label: { type: String, required: true },
});
const emit = defineEmits<{ commit: [value: JsonValue | undefined] }>();
const shown = computed(() => textOf(props.value));
const draft = shallowRef<string | null>(null);
const options = computed(() => (props.editor.options ?? []).map((option) => textOf(option)));
const commit = (raw: string | boolean) => {
  draft.value = null;
  const next = editorValue(props.editor, raw);
  if (textOf(next) === shown.value) return;
  emit("commit", next);
};
const onCheck = (event: Event) => {
  commit(inputChecked(event));
  if (event.target instanceof HTMLInputElement) event.target.checked = props.value === true;
};
const onSelect = (event: Event) => {
  commit(inputValue(event));
  if (event.target instanceof HTMLSelectElement) event.target.value = shown.value;
};
const onKeydown = (event: KeyboardEvent) => {
  event.stopPropagation();
  if (event.key === "Enter" && event.currentTarget instanceof HTMLInputElement) {
    commit(event.currentTarget.value);
  }
  if (event.key === "Escape") draft.value = null;
};
const onBlur = (event: FocusEvent) => {
  if (draft.value !== null) commit(inputValue(event));
};
</script>

<template>
  <input
    v-if="editor.kind === 'boolean'"
    type="checkbox"
    :aria-label="label"
    :class="fieldCheckbox"
    :checked="value === true"
    @click.stop
    @change="onCheck"
  />
  <select
    v-else-if="editor.kind === 'select'"
    :aria-label="label"
    :class="cn(fieldSelect, 'w-36')"
    :value="shown"
    @click.stop
    @keydown.stop
    @change="onSelect"
  >
    <option v-if="shown === ''" value="">—</option>
    <option v-for="option in options" :key="option" :value="option">{{ option }}</option>
  </select>
  <input
    v-else
    :type="editor.kind === 'number' ? 'number' : 'text'"
    :aria-label="label"
    :class="cn(fieldInput, 'w-36')"
    :value="draft ?? shown"
    @click.stop
    @input="draft = inputValue($event)"
    @blur="onBlur"
    @keydown="onKeydown"
  />
</template>
