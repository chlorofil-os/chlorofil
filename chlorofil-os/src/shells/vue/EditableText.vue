<script setup lang="ts">
/**
 * A card title that can be renamed in place (spec 05-shell §4.3), as the React shell's
 * `EditableText`: a button showing the title (`hint` its tooltip) that turns into an input on a
 * click or `startEditing` (exposed, the target of `ui.card.beginRename`). Enter or blur commits the
 * trimmed draft through `change`, an unchanged one too; a whitespace-only draft reverts (DS §2.2);
 * until something is typed the input follows `value`, a typed draft stays when it changes; the draft
 * is capped at `maxLength` after trimming. Enter and Escape are consumed (the shell must not also
 * zoom out, spec 05-shell §2.4), and focus returns where the edit started, else to the title. Not
 * editable: plain text.
 */
import { nextTick, ref, watch } from "vue";
import { capTitleDraft, MAX_TITLE_LENGTH } from "@/core";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";

const props = defineProps({
  value: { type: String, required: true },
  editable: { type: Boolean, default: true },
  textClass: { type: String, default: "" },
  textId: { type: String, default: undefined },
  maxLength: { type: Number, default: MAX_TITLE_LENGTH },
  label: { type: String, default: "Card title" },
  hint: { type: String, default: "Click to rename" },
});
const emit = defineEmits<{ change: [title: string] }>();
const editing = ref(false);
const draft = ref<string | null>(null);
const input = ref<HTMLInputElement | null>(null);
const display = ref<HTMLButtonElement | null>(null);
let returnTo: FocusTarget | null = null;
let restore = false;

watch(editing, async (now) => {
  await nextTick();
  if (now) {
    input.value?.focus();
    input.value?.select();
    return;
  }
  if (!restore) return;
  restore = false;
  const target = returnTo;
  returnTo = null;
  (target?.isConnected ? target : display.value)?.focus();
});

const begin = (from: FocusTarget | null) => {
  returnTo = from;
  draft.value = null;
  editing.value = true;
};
const commit = () => {
  if (!editing.value) return;
  const next = (draft.value ?? props.value).trim();
  draft.value = null;
  editing.value = false;
  if (next) emit("change", next);
};
const onKeydown = (event: KeyboardEvent) => {
  if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
  event.preventDefault();
  event.stopPropagation();
  restore = true;
  if (event.key === "Enter") commit();
  else {
    draft.value = null;
    editing.value = false;
  }
};
const onInput = (event: Event) => {
  if (event.target instanceof HTMLInputElement) {
    draft.value = capTitleDraft(event.target.value, props.maxLength);
    if (event.target.value !== draft.value) event.target.value = draft.value;
  }
};
const base = "block w-full truncate text-left text-sm";

defineExpose({
  startEditing: () => {
    if (!props.editable) return false;
    begin(activeFocusTarget());
    return true;
  },
});
</script>

<template>
  <span v-if="!editable" :id="textId" :class="cn(base, 'text-foreground', textClass)">{{
    value
  }}</span>
  <input
    v-else-if="editing"
    :id="textId"
    ref="input"
    :aria-label="label"
    :value="draft ?? value"
    :class="cn(base, 'bg-transparent text-foreground outline-none', textClass)"
    @input="onInput"
    @blur="commit"
    @keydown="onKeydown"
  />
  <button
    v-else
    :id="textId"
    ref="display"
    type="button"
    :title="hint"
    :class="cn(base, 'text-foreground transition-colors hover:text-primary', textClass)"
    @click.stop="begin(null)"
  >
    {{ value }}
  </button>
</template>
