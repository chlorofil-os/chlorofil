<script setup lang="ts">
/**
 * One control of the runtime field form (spec 03-views §3.4) labelled by its field: a select,
 * checkbox or date commits at once, text and number on Enter or blur; a refusal shows under it.
 */
import { computed, type PropType, useId } from "vue";
import type { CardId } from "@/core";
import { useControllerSnapshot } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import type { FieldControl } from "@/shell-common/fields";
import { textOf } from "@/shell-common/layouts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { createFieldRowController } from "@/shell-common/fieldRowController";
import type { VueShell } from "./shell";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  cardId: { type: String as PropType<CardId>, required: true },
  control: { type: Object as PropType<FieldControl>, required: true },
  readOnly: { type: Boolean, default: false },
});
const id = useId();
const row = createFieldRowController(props.shell.context, props.cardId, () => props.control);
const view = useControllerSnapshot(row);
const message = computed(() => view.value.message);
const value = computed(() => view.value.draft ?? props.control.value);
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
        @change="row.commit(inputChecked($event))"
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
        @change="row.commit(inputValue($event))"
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
        @input="row.input(inputValue($event))"
        @blur="row.blur(inputValue($event))"
        @keydown.enter="row.commit(inputValue($event))"
      />
    </template>
    <p v-if="message" :id="`${id}-message`" role="alert" class="text-xs text-destructive">
      {{ message }}
    </p>
  </div>
</template>
