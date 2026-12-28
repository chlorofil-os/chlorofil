<script setup lang="ts">
/**
 * The card picker (spec 05-shell §4.5, §4.9, 04-facts-query §6), as the React shell's
 * `MovePicker`, what the dialog queue's `picker` slot opens (Move to…, Copy to…, Link to existing
 * card…): a dialog listing every card as an indented tree, each disabled with its reason where the
 * card cannot go. The Move / Copy toggle (a radio group, arrow keys switch; none in link mode)
 * picks the call. A filter field (APG combobox) narrows the list to titles containing its text,
 * shown flat with their location; Up/Down, Home/End move over enabled rows only, Enter chooses.
 * The lit row is the hovered one, else the active one; a lit disabled row shows its reason
 * inline, and choosing it puts the reason in the live line. The state and the calls are
 * picker.ts `usePicker`'s.
 */
import { nextTick, type PropType, ref, useId } from "vue";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import { PICKER_MODES, type PickerMode } from "@/shell-common/picker";
import type { PickerRequest } from "@/shell-common/tools/ui";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { usePicker } from "./picker";
import type { VueShell } from "./shell";
import Icon from "./Icon.vue";
import ModalDialog from "./ModalDialog.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  request: { type: Object as PropType<PickerRequest>, required: true },
});
const emit = defineEmits<{ close: [] }>();
const { strings } = props.shell.context.config;
const picker = usePicker(props.shell, props.request, () => emit("close"));
const { mode, query, error, title, rows, active, lit } = picker;
const titleId = useId();
const listId = useId();
const optionId = useId();
const input = ref<HTMLInputElement | null>(null);
const modeButtons = ref<HTMLButtonElement[]>([]);
const rowId = (i: number) => `${optionId}-${String(i)}`;
const modeLabel = (value: PickerMode) =>
  value === "move" ? strings.pickerMove : strings.pickerCopy;
const onInputKey = (event: KeyboardEvent) => {
  const { handled, shown } = picker.key(event.key);
  if (!handled) return;
  event.preventDefault();
  if (shown !== undefined)
    document.getElementById(rowId(shown))?.scrollIntoView({ block: "nearest" });
};
const onModeKey = (event: KeyboardEvent) => {
  const next = picker.modeKey(event.key);
  if (!next) return;
  event.preventDefault();
  void nextTick(() => modeButtons.value[PICKER_MODES.indexOf(next)]?.focus());
};
const onInput = (event: Event) => picker.setQuery(inputValue(event));
</script>

<template>
  <ModalDialog
    :labelled-by="titleId"
    placement="top"
    :initial-focus="() => input"
    panel-class="p-0"
    @dismiss="emit('close')"
  >
    <div class="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <h2 :id="titleId" class="shrink-0 truncate text-lg font-semibold text-foreground">
        {{ title }}
      </h2>
      <div
        v-if="request.mode !== 'link'"
        role="radiogroup"
        :aria-label="strings.pickerMode"
        class="inline-flex shrink-0 self-start rounded-sm border border-border p-0.5"
      >
        <button
          v-for="value in PICKER_MODES"
          :key="value"
          ref="modeButtons"
          type="button"
          role="radio"
          :aria-checked="mode === value ? 'true' : 'false'"
          :tabindex="mode === value ? 0 : -1"
          :class="
            cn(
              'rounded-sm px-3 py-1 text-sm font-medium transition-colors',
              focusRing,
              mode === value
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
          @click="picker.setMode(value)"
          @keydown="onModeKey"
        >
          {{ modeLabel(value) }}
        </button>
      </div>
      <input
        ref="input"
        type="text"
        role="combobox"
        :aria-label="strings.pickerFilter"
        aria-expanded="true"
        :aria-controls="listId"
        aria-autocomplete="list"
        :aria-activedescendant="rows[active] ? rowId(active) : undefined"
        :placeholder="strings.pickerFilter"
        spellcheck="false"
        :value="query"
        :class="cn(fieldInput, 'w-full shrink-0')"
        @input="onInput"
        @keydown="onInputKey"
      />
      <div
        :id="listId"
        role="listbox"
        :aria-label="strings.pickerList"
        :class="
          cn('min-h-0 flex-1 overflow-y-auto rounded-sm border border-border py-1', scrollArea)
        "
        @mouseleave="picker.hover(null)"
      >
        <div
          v-for="(row, i) in rows"
          :id="rowId(i)"
          :key="row.id"
          role="option"
          :aria-selected="i === active ? 'true' : 'false'"
          :aria-disabled="row.reason !== null ? 'true' : undefined"
          :aria-label="row.label"
          :aria-description="row.reason ?? undefined"
          :title="row.reason ?? undefined"
          :data-picker-id="row.id"
          :style="{ paddingLeft: `${String(row.indent)}px` }"
          :class="
            cn(
              'flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11',
              i === lit && 'bg-accent',
              row.reason !== null ? 'text-muted-foreground' : 'text-foreground',
            )
          "
          @pointermove="picker.hover(i)"
          @mousedown.prevent
          @click="picker.click(i)"
        >
          <Icon
            :icon="row.icon"
            :px="16"
            icon-class="shrink-0 text-muted-foreground"
            :resolver="shell.iconResolver"
          />
          <span class="min-w-0 truncate">{{ row.title }}</span>
          <span v-if="row.location" class="min-w-0 shrink truncate text-xs text-muted-foreground">{{
            row.location
          }}</span>
          <span
            v-if="row.reason !== null && i === lit"
            data-picker-reason=""
            class="ml-auto shrink-0 text-xs italic"
            >{{ row.reason }}</span
          >
        </div>
      </div>
      <p aria-live="polite" class="shrink-0 text-sm text-destructive empty:hidden">{{ error }}</p>
      <div class="flex shrink-0 justify-end">
        <button type="button" :class="textButton()" @click="emit('close')">
          {{ strings.cancel }}
        </button>
      </div>
    </div>
  </ModalDialog>
</template>
