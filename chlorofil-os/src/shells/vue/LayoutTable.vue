<script setup lang="ts">
/**
 * The `table` layout (spec 03-views §3.1, §3.2), as the React shell's `LayoutTable`: a
 * multi-selectable `grid` (`data-layout-table`) named by the layout's owner; a header button per
 * column (`data-column`, `aria-sort`) cycles its sort ascending, descending, then the source's
 * order (layouts.ts `useTableSort`); a `TableRow` per item.
 */
import { computed, type PropType } from "vue";
import type { WorkspaceState } from "@/core";
import { cn } from "@/lib/cn";
import { focusRing, layoutTable, layoutTh } from "@/shell-common/classes";
import { type LayoutItem, type TableColumn, tableRows } from "@/shell-common/layouts";
import type { LayoutSelection } from "./layouts";
import type { VueShell } from "./shell";
import Icon from "./Icon.vue";
import TableRow from "./TableRow.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  items: { type: Array as PropType<readonly LayoutItem[]>, required: true },
  columns: { type: Array as PropType<readonly TableColumn[]>, required: true },
  selection: { type: Object as PropType<LayoutSelection>, required: true },
  label: { type: String, required: true },
});
const { sort, cycle } = props.selection.table;
const rows = computed(() => tableRows(props.state, props.items, props.columns, sort.value));
const dirOf = (key: string) => (sort.value?.key === key ? sort.value.dir : undefined);
const ariaSort = (key: string) => {
  const dir = dirOf(key);
  return dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none";
};
const headerButton = cn("inline-flex items-center gap-1 rounded-sm", focusRing);
</script>

<template>
  <table
    role="grid"
    aria-multiselectable="true"
    :aria-label="label"
    data-layout-table=""
    :class="layoutTable"
  >
    <thead>
      <tr>
        <th
          v-for="c in columns"
          :key="c.key"
          scope="col"
          :aria-sort="ariaSort(c.key)"
          :class="layoutTh"
        >
          <button type="button" :data-column="c.key" :class="headerButton" @click="cycle(c.key)">
            {{ c.label }}
            <Icon
              v-if="dirOf(c.key)"
              :icon="{ name: dirOf(c.key) === 'asc' ? 'arrow-up' : 'arrow-down' }"
              :px="12"
              :resolver="shell.iconResolver"
            />
          </button>
        </th>
      </tr>
    </thead>
    <tbody>
      <TableRow
        v-for="item in rows"
        :key="item.id"
        :shell="shell"
        :state="state"
        :item="item"
        :columns="columns"
        :selection="selection"
      />
    </tbody>
  </table>
</template>
