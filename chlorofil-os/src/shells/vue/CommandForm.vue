<script setup lang="ts">
/**
 * The quick switcher's argument form (spec 05-shell §7), as the React shell's `CommandForm`: the
 * command's remaining required arguments generated from its schema subset (text or number inputs,
 * a checkbox, a select for an enum) under its title and target. Enter or Run runs it (`run`
 * returns the first field with a message, which takes focus); a tool error stays on the form as an
 * alert; Back returns to the list. Values and checks are the switcher controller's.
 */
import { onMounted, type PropType, ref } from "vue";
import { cn } from "@/lib/cn";
import {
  buttonBase,
  buttonVariant,
  fieldCheckbox,
  fieldInput,
  fieldSelect,
} from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import type { FormState } from "@/shell-common/switcher";

const props = defineProps({
  form: { type: Object as PropType<FormState>, required: true },
  strings: { type: Object as PropType<ShellStrings>, required: true },
  formId: { type: String, required: true },
  setField: {
    type: Function as PropType<(name: string, value: string | boolean) => void>,
    required: true,
  },
  run: { type: Function as PropType<() => string | undefined>, required: true },
});
const emit = defineEmits<{ back: [] }>();
const root = ref<HTMLFormElement | null>(null);
const headingId = `${props.formId}-heading`;
const fieldId = (name: string) => `${props.formId}-${name}`;
onMounted(() => root.value?.querySelector<HTMLElement>("input, select")?.focus());

const submit = () => {
  const first = props.run();
  if (first !== undefined) document.getElementById(fieldId(first))?.focus();
};
const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== "Enter" || event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  submit();
};
const valueOf = (event: Event) =>
  event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
    ? event.target.value
    : "";
const checkedOf = (event: Event) =>
  event.target instanceof HTMLInputElement ? event.target.checked : false;
const text = (raw: string | boolean | undefined) => (typeof raw === "string" ? raw : "");
const button = cn(buttonBase, buttonVariant.secondary);
const primary = cn(buttonBase, buttonVariant.primary);
</script>

<template>
  <form
    ref="root"
    :aria-labelledby="headingId"
    novalidate
    class="flex min-h-0 flex-col"
    @submit.prevent
    @keydown="onKeydown"
  >
    <div class="shrink-0 border-b border-border p-3">
      <h2 :id="headingId" class="text-sm font-semibold text-foreground">
        {{ form.command.title }}
      </h2>
      <p v-if="form.command.target" class="truncate text-xs text-muted-foreground">
        {{ form.command.target }}
      </p>
    </div>
    <div class="space-y-3 p-3">
      <template v-for="field in form.command.fields" :key="field.name">
        <label
          v-if="field.kind === 'boolean' && !field.options"
          class="flex items-center gap-2 text-sm text-foreground"
        >
          <input
            type="checkbox"
            :checked="form.values[field.name] === true"
            :class="fieldCheckbox"
            @change="setField(field.name, checkedOf($event))"
          />
          {{ field.label }}
        </label>
        <div v-else>
          <label :for="fieldId(field.name)" class="text-sm text-foreground">{{
            field.label
          }}</label>
          <select
            v-if="field.options"
            :id="fieldId(field.name)"
            :value="text(form.values[field.name]) || '0'"
            :class="cn(fieldSelect, 'mt-1 w-full')"
            @change="setField(field.name, valueOf($event))"
          >
            <option v-for="(value, k) in field.options" :key="String(value)" :value="String(k)">
              {{ String(value) }}
            </option>
          </select>
          <input
            v-else
            :id="fieldId(field.name)"
            :type="field.kind === 'string' ? 'text' : 'number'"
            :value="text(form.values[field.name])"
            :aria-invalid="form.invalid[field.name] ? 'true' : undefined"
            :aria-describedby="
              form.invalid[field.name] ? `${fieldId(field.name)}-message` : undefined
            "
            :class="cn(fieldInput, 'mt-1 w-full')"
            @input="setField(field.name, valueOf($event))"
          />
          <p
            v-if="form.invalid[field.name]"
            :id="`${fieldId(field.name)}-message`"
            class="mt-1 text-xs text-destructive"
          >
            {{ form.invalid[field.name] }}
          </p>
        </div>
      </template>
      <p v-if="form.error" role="alert" class="text-sm text-destructive">{{ form.error }}</p>
    </div>
    <div class="flex shrink-0 justify-end gap-2 border-t border-border p-3">
      <button type="button" :class="button" @click="emit('back')">
        {{ strings.commandBack }}
      </button>
      <button type="button" :class="primary" @click="submit">{{ strings.commandRun }}</button>
    </div>
  </form>
</template>
