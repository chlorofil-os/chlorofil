<script setup lang="ts">
/**
 * Plus (spec 05-shell §4.2), as the React shell's `AddButton`: named `label` (the default child
 * type's "Add …", else "Add card"). With at most one entry the card accepts now it adds it (or does
 * nothing) without a menu; with more it is a menu button (APG) listing them, by label, then "New
 * from template ▸ <title>" (toolbar.ts `useAddButton`); the button carries the menu button's ARIA
 * only then. Disabled with `reason` (a full `maxChildren`, no type that fits).
 */
import { computed, type PropType } from "vue";
import type { CardId, CardNode, CardTypeDef } from "@/core";
import type { VueShell } from "./shell";
import { useAddButton } from "./toolbar";
import IconButton from "./IconButton.vue";
import PopupMenu from "./PopupMenu.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  label: { type: String, required: true },
  types: { type: Array as PropType<readonly CardTypeDef[]>, required: true },
  size: { type: String as PropType<"xs" | "sm">, default: "sm" },
  reason: { type: String as PropType<string | null>, default: null },
  onAdd: { type: Function as PropType<(id: CardId) => void>, default: undefined },
});
const { button, many, entries } = useAddButton(
  props.shell,
  () => props.node,
  () => props.types,
  props.onAdd,
);
const { open, opener, id, aria } = button;
const menuAria = computed(() => (many.value ? aria.value : {}));
const onClick = (event: MouseEvent) => {
  if (!props.reason) button.onClick(event);
};
const onKeydown = (event: KeyboardEvent) => {
  if (many.value && !props.reason) button.onKeydown(event);
};
</script>

<template>
  <IconButton
    v-bind="menuAria"
    icon="plus"
    :label="label"
    :size="size"
    :reason="reason"
    :resolver="shell.iconResolver"
    @click="onClick"
    @keydown="onKeydown"
  />
  <PopupMenu
    v-if="open && opener"
    :id="id"
    :label="label"
    :entries="entries()"
    :anchor="opener"
    :initial-focus="open"
    :opener="opener"
    :resolver="shell.iconResolver"
    @close="button.close()"
  />
</template>
