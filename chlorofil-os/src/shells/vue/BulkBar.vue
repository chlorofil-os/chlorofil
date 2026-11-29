<script setup lang="ts">
/**
 * The bulk bar (spec 03-views §3.3, 05-shell §4.10), as the React shell's `BulkBar`: a `toolbar`
 * named "Selected cards" (`data-bulk-bar`) with the count (a polite live line) and the bulk items
 * (`data-bulk`, shell-common `bulkItems`), each one registry call with the selection; a refused
 * item is `aria-disabled` with its reason.
 */
import { computed, type PropType } from "vue";
import type { CardId, IconRef, WorkspaceState } from "@/core";
import { bulkBar, bulkButton } from "@/shell-common/classes";
import { type BulkItem, bulkItems, selectedText } from "@/shell-common/selection";
import type { VueShell } from "./shell";
import { useToolRevision } from "./toolbar";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  ids: { type: Array as PropType<readonly CardId[]>, required: true },
});
const { registry, config } = props.shell.context;
const revision = useToolRevision(props.shell);
const items = computed(() => {
  void revision.value;
  return bulkItems(registry, config.strings, props.state, props.ids, {
    openPicker: props.shell.actions.openPicker,
  });
});
const iconOf = (item: BulkItem): IconRef =>
  typeof item.icon === "string" ? { name: item.icon } : item.icon;
const run = (item: BulkItem) => {
  if (item.disabledReason === null) item.onSelect();
};
</script>

<template>
  <div role="toolbar" :aria-label="config.strings.bulkActions" data-bulk-bar="" :class="bulkBar">
    <span role="status" aria-live="polite" class="font-medium">{{
      selectedText(config.strings, ids.length)
    }}</span>
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      :data-bulk="item.key"
      :aria-disabled="item.disabledReason !== null ? 'true' : undefined"
      :title="item.disabledReason ?? undefined"
      :aria-description="item.disabledReason ?? undefined"
      :class="bulkButton"
      @click="run(item)"
    >
      <Icon :icon="iconOf(item)" :px="14" :resolver="shell.iconResolver" />
      {{ item.label }}
    </button>
  </div>
</template>
