<script setup lang="ts">
/**
 * One `list` row or leaf row (spec 03-views §3.1, decision 156), as the React shell's `LayoutRow`:
 * an `option` of the rows' listbox (`data-layout-item`, a shell frame `data-chlorofil-card`) with
 * the type icon, the title (its Open button, `workspace.nav.focus`), the summary badge, then the
 * summary line, or for a leaf its thumbnail view embedded in the row; a query's match shows its
 * location, a bin item its facts (`binDetails`, decision 198). It holds the roving tab stop while
 * active; the card menu opens from `⋮`, right-click, Shift+F10 and long-press.
 */
import { computed, type PropType } from "vue";
import { selectReadOnly } from "@/core";
import { useWorkspace } from "@/bindings/vue";
import { binDetails } from "@/shell-common/binFacts";
import { layoutRow, layoutRowTitle } from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import type { LayoutItem } from "@/shell-common/layouts";
import { type LayoutSelection, useRowEvents } from "./layouts";
import type { VueShell } from "./shell";
import CardMenuButton from "./CardMenuButton.vue";
import CardView from "./CardView.vue";
import Icon from "./Icon.vue";
import SummaryBadge from "./SummaryBadge.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  item: { type: Object as PropType<LayoutItem>, required: true },
  selection: { type: Object as PropType<LayoutSelection>, required: true },
  query: { type: Boolean, default: false },
});
const { strings } = props.shell.context.config;
const id = props.item.id;
const readOnly = useWorkspace(props.shell.context.store, (state) => selectReadOnly(state, id));
const open = () => props.shell.actions.focus(props.item.id);
const events = useRowEvents(props.shell, props.selection, () => props.item.id, open);
const selected = computed(() => props.selection.selected.value.includes(props.item.id));
const tabbable = computed(() => props.selection.active.value === props.item.id);
const line = computed(() => {
  const { summary } = props.item.read;
  return summary.text ?? summary.status?.label ?? "";
});
const facts = computed(() => {
  const { bin } = props.item;
  return bin ? binDetails(strings, bin.item, bin.archive) : "";
});
const onTitle = (event: MouseEvent) => {
  event.stopPropagation();
  open();
};
</script>

<template>
  <div
    role="option"
    :aria-selected="selected ? 'true' : 'false'"
    :aria-label="item.read.meta.title"
    :data-layout-item="item.id"
    :data-query-item="query ? item.id : undefined"
    :data-chlorofil-card="item.id"
    :data-leaf="item.leaf ? '' : undefined"
    :data-readonly="readOnly ? '' : undefined"
    :tabindex="tabbable ? 0 : -1"
    :class="layoutRow(selected)"
    v-bind="events"
  >
    <Icon
      :icon="typeIconRef(item.node)"
      :px="16"
      icon-class="mt-0.5 shrink-0 text-muted-foreground"
      :resolver="shell.iconResolver"
    />
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <div class="flex min-w-0 items-center gap-2">
        <button type="button" tabindex="-1" :class="layoutRowTitle" @click="onTitle">
          {{ item.read.meta.title }}
        </button>
        <SummaryBadge :summary="item.read.summary" />
      </div>
      <p
        v-if="query && item.read.location"
        class="truncate text-xs text-muted-foreground"
        :title="item.read.location"
      >
        {{ item.read.location }}
      </p>
      <p
        v-if="facts"
        data-bin-facts=""
        class="truncate text-xs text-muted-foreground"
        :title="facts"
      >
        {{ facts }}
      </p>
      <div v-if="item.leaf" class="flex min-h-0 flex-col text-sm">
        <CardView :shell="shell" :node="item.node" size="thumbnail" />
      </div>
      <p v-else-if="line" class="line-clamp-2 break-words text-xs text-muted-foreground">
        {{ line }}
      </p>
    </div>
    <CardMenuButton :shell="shell" :card-id="item.id" size="xs" />
  </div>
</template>
