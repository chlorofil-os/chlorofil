<script setup lang="ts">
/**
 * One generated input of a channel form (spec 07-commands §10 subset), as the React shell's
 * `FieldInput`: a checkbox, a select (an enum) or a typed input with its label (" *" when
 * required), description and error (`data-field`, `data-field-error`, `aria-invalid`,
 * `aria-describedby`).
 */
import { computed, type PropType, useId } from "vue";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import type { ChannelField } from "@/shell-common/notifications";
import type { ShellStrings } from "@/shell-common/strings";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";

const props = defineProps({
  field: { type: Object as PropType<ChannelField>, required: true },
  value: { type: [String, Boolean] as PropType<string | boolean>, default: undefined },
  error: { type: String as PropType<"required" | "invalid">, default: undefined },
  strings: { type: Object as PropType<ShellStrings>, required: true },
  placeholder: { type: String, default: undefined },
});
const emit = defineEmits<{ change: [value: string | boolean] }>();
const id = useId();
const errorId = `${id}-error`;
const helpId = `${id}-help`;
const described = computed(() =>
  props.error ? errorId : props.field.description ? helpId : undefined,
);
const label = computed(() => `${props.field.label}${props.field.required ? " *" : ""}`);
const text = computed(() => (typeof props.value === "string" ? props.value : ""));
</script>

<template>
  <label
    v-if="field.input === 'checkbox'"
    class="flex items-center gap-2 text-sm text-foreground"
    :data-field="field.name"
  >
    <input
      type="checkbox"
      :class="fieldCheckbox"
      :checked="value === true"
      @change="emit('change', inputChecked($event))"
    />
    {{ label }}
  </label>
  <div v-else class="flex flex-col gap-1" :data-field="field.name">
    <label :for="id" class="text-xs text-muted-foreground">{{ label }}</label>
    <select
      v-if="field.input === 'select'"
      :id="id"
      :class="fieldSelect"
      :value="text"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="described"
      @change="emit('change', inputValue($event))"
    >
      <option value="" />
      <option v-for="option in field.options ?? []" :key="option" :value="option">
        {{ option }}
      </option>
    </select>
    <input
      v-else
      :id="id"
      :type="field.input"
      :class="fieldInput"
      :value="text"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="described"
      :placeholder="placeholder"
      :step="field.integer ? 1 : undefined"
      @input="emit('change', inputValue($event))"
    />
    <p v-if="field.description && !error" :id="helpId" class="text-xs text-muted-foreground">
      {{ field.description }}
    </p>
    <p v-if="error" :id="errorId" :data-field-error="error" class="text-xs text-destructive">
      {{ error === "required" ? strings.fieldRequired : strings.fieldInvalid }}
    </p>
  </div>
</template>
