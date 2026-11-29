<script setup lang="ts">
/**
 * The `timeline` layout (spec 03-views §3.1), as the React shell's `LayoutTimeline`
 * (`data-layout-timeline`): the range's first and last day, then a row per card with a `start`, its
 * title and its bar (`data-start`, `data-end`) from `start` to `end` (one day without an `end`)
 * placed in the range of all bars, opening its card; a selected one is `data-selected`. The cards
 * without a start are counted under it.
 */
import { computed, type PropType } from "vue";
import type { CardId, CardLayoutOptions, WorkspaceState } from "@/core";
import { timelineBar, timelineTrack } from "@/shell-common/classes";
import {
  type LayoutItem,
  layoutValue,
  timeline,
  undatedText,
  valueText,
} from "@/shell-common/layouts";
import type { VueShell } from "./shell";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  items: { type: Array as PropType<readonly LayoutItem[]>, required: true },
  selected: { type: Array as PropType<readonly CardId[]>, required: true },
  options: { type: Object as PropType<CardLayoutOptions>, default: undefined },
});
const { strings } = props.shell.context.config;
const line = computed(() =>
  timeline(props.state, props.items, props.options?.start, props.options?.end),
);
const undated = computed(() => undatedText(strings, line.value.undated));
const barText = (item: LayoutItem) =>
  valueText(props.state, layoutValue(props.state, item, { meta: "title" }));
</script>

<template>
  <div data-layout-timeline="" class="flex flex-col gap-1">
    <div v-if="line.bars.length > 0" class="flex justify-between text-[11px] text-muted-foreground">
      <span>{{ line.from }}</span>
      <span>{{ line.to }}</span>
    </div>
    <div v-for="bar in line.bars" :key="bar.item.id" class="flex items-center gap-3">
      <span class="w-40 shrink-0 truncate text-sm">{{ bar.item.read.meta.title }}</span>
      <div :class="timelineTrack">
        <button
          type="button"
          :data-layout-item="bar.item.id"
          :data-chlorofil-card="bar.item.id"
          :data-start="bar.start"
          :data-end="bar.end"
          :data-selected="selected.includes(bar.item.id) ? 'true' : undefined"
          :title="`${bar.start} – ${bar.end}`"
          :class="timelineBar"
          :style="{ left: `${bar.left}%`, width: `${bar.width}%` }"
          @click="shell.actions.focus(bar.item.id)"
        >
          <span class="truncate">{{ barText(bar.item) }}</span>
        </button>
      </div>
    </div>
    <p v-if="undated" class="text-xs text-muted-foreground">{{ undated }}</p>
  </div>
</template>
