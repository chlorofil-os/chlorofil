<script setup lang="ts">
/** `list` rows and leaf rows in a multi-selectable listbox named by the layout's owner. */
import type { PropType } from "vue";
import { layoutRows } from "@/shell-common/classes";
import type { LayoutItem } from "@/shell-common/layouts";
import type { LayoutSelection } from "./layouts";
import type { VueShell } from "./shell";
import LayoutRow from "./LayoutRow.vue";

defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  items: { type: Array as PropType<readonly LayoutItem[]>, required: true },
  label: { type: String, required: true },
  selection: { type: Object as PropType<LayoutSelection>, required: true },
  query: { type: Boolean, default: false },
});
</script>

<template>
  <div role="listbox" aria-multiselectable="true" :aria-label="label" :class="layoutRows">
    <LayoutRow
      v-for="item in items"
      :key="item.id"
      :shell="shell"
      :item="item"
      :selection="selection"
      :query="query"
    />
  </div>
</template>
