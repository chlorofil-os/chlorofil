<script setup lang="ts">
/**
 * One control of the runtime field form (spec 03-views §3.4), as the React shell's `FieldRow`: a
 * checkbox, select (an enum), number, date or text input labelled by the field. A select,
 * checkbox or date commits at once, text and number on Enter or blur (fields.ts `useFieldRow`);
 * a refusal shows under it (`aria-invalid`, `aria-describedby`). Read-only cards disable it.
 */
import { computed, type PropType, useId } from "vue";
import type { CardId } from "@/core";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import type { FieldControl } from "@/shell-common/fields";
import { textOf } from "@/shell-common/layouts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { useFieldRow } from "./fields";
import type { VueShell } from "./shell";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  cardId: { type: String as PropType<CardId>, required: true },
  control: { type: Object as PropType<FieldControl>, required: true },
  readOnly: { type: Boolean, default: false },
});
const id = useId();
const row = useFieldRow(props.shell, props.cardId, () => props.control);
const { value, draft, message, commit } = row;
const common = computed(() => ({
  id,
  disabled: props.readOnly,
  "data-field": props.control.field.name,
  "aria-invalid": message.value ? "true" : undefined,
  "aria-describedby": message.value ? `${id}-message` : undefined,
}));
const inputType = computed(() =>
  props.control.control === "number"
    ? "number"
    : props.control.control === "date"
      ? "date"
      : "text",
);
const text = computed(() => (typeof value.value === "string" ? value.value : ""));
const onInput = (event: Event) => {
  draft.value = inputValue(event);
  if (props.control.control === "date") commit(inputValue(event));
};
const onBlur = (event: Event) => {
  if (draft.value !== null) commit(inputValue(event));
};
</script>

<template>
  <div class="flex flex-col gap-1">
    <label
      v-if="control.control === 'checkbox'"
      :for="id"
      class="flex items-center gap-2 text-sm text-foreground"
    >
      <input
        type="checkbox"
        :class="fieldCheckbox"
        :checked="value === true"
        v-bind="common"
        @change="commit(inputChecked($event))"
      />
      {{ control.field.label }}
    </label>
    <template v-else>
      <label :for="id" class="text-xs font-medium text-muted-foreground">
        {{ control.field.label }}
      </label>
      <select
        v-if="control.control === 'select'"
        :class="cn(fieldSelect, 'w-56')"
        :value="text"
        v-bind="common"
        @change="commit(inputValue($event))"
      >
        <option v-if="!control.field.required" value="">—</option>
        <option
          v-for="(option, i) in control.field.options ?? []"
          :key="textOf(option)"
          :value="String(i)"
        >
          {{ textOf(option) }}
        </option>
      </select>
      <input
        v-else
        :type="inputType"
        :class="cn(fieldInput, 'w-56')"
        :value="text"
        v-bind="common"
        @input="onInput"
        @blur="onBlur"
        @keydown.enter="commit(inputValue($event))"
      />
    </template>
    <p v-if="message" :id="`${id}-message`" role="alert" class="text-xs text-destructive">
      {{ message }}
    </p>
  </div>
</template>
