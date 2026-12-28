<script setup lang="ts">
/**
 * The `calendar` layout (spec 03-views §3.1), as the React shell's `LayoutCalendar`
 * (`data-layout-calendar` its month): previous and next month around the month's name, a row of
 * weekday column headers, then the month (Monday first) with each card's item on the day of its
 * `date` (`data-day`), three a day then "+N more" (`data-day-more`); today's date filled
 * (`data-today`, `aria-current="date"`); the cards without a date counted under it. An item is a
 * drag source and opens its card; a selected one is `data-selected`. A day is a drop target
 * calling `dropAction` with the ISO date (layouts.ts `useLayoutDrop`).
 */
import { computed, type PropType, shallowRef } from "vue";
import { type CardId, type CardLayoutOptions, summaryNow, type WorkspaceState } from "@/core";
import {
  calendarDate,
  calendarDay,
  calendarGrid,
  calendarItem,
  calendarMore,
  calendarWeekday,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import {
  calendarMonth,
  currentMonth,
  type LayoutItem,
  shiftMonth,
  todayOf,
  undatedText,
} from "@/shell-common/layouts";
import { fill } from "@/shell-common/strings";
import { useLayoutDrop } from "./layouts";
import type { VueShell } from "./shell";
import Icon from "./Icon.vue";
import IconButton from "./IconButton.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  state: { type: Object as PropType<WorkspaceState>, required: true },
  items: { type: Array as PropType<readonly LayoutItem[]>, required: true },
  selected: { type: Array as PropType<readonly CardId[]>, required: true },
  options: { type: Object as PropType<CardLayoutOptions>, default: undefined },
});
const { strings } = props.shell.context.config;
const month = shallowRef(currentMonth(new Date(summaryNow())));
const drop = useLayoutDrop(
  props.shell,
  () => props.state,
  () => props.options,
);
const grid = computed(() =>
  calendarMonth(
    props.state,
    props.items,
    props.options?.date,
    month.value,
    undefined,
    todayOf(new Date(summaryNow())),
  ),
);
const undated = computed(() => undatedText(strings, grid.value.undated));
const shift = (by: number) => {
  month.value = shiftMonth(month.value, by);
};
</script>

<template>
  <div :data-layout-calendar="month" class="flex flex-col gap-2">
    <div class="flex items-center gap-2">
      <IconButton
        icon="chevron-left"
        :label="strings.layoutPrevMonth"
        :resolver="shell.iconResolver"
        @click="shift(-1)"
      />
      <h3 class="min-w-40 text-center text-sm font-semibold text-foreground">{{ grid.label }}</h3>
      <IconButton
        icon="chevron-right"
        :label="strings.layoutNextMonth"
        :resolver="shell.iconResolver"
        @click="shift(1)"
      />
    </div>
    <div role="grid" :aria-label="grid.label" :class="calendarGrid">
      <div role="row" class="contents">
        <div v-for="name in grid.weekdays" :key="name" role="columnheader" :class="calendarWeekday">
          {{ name }}
        </div>
      </div>
      <div v-for="(week, w) in grid.weeks" :key="w" role="row" class="contents">
        <div
          v-for="day in week"
          :key="day.day"
          role="gridcell"
          :data-day="day.day"
          :data-out="day.inMonth ? undefined : 'true'"
          :data-today="day.today ? 'true' : undefined"
          :aria-current="day.today ? 'date' : undefined"
          :class="calendarDay"
          v-bind="drop.target(day.day, day.day)"
        >
          <span :class="calendarDate(day.today)">{{ day.date }}</span>
          <button
            v-for="item in day.shown"
            :key="item.id"
            type="button"
            draggable="true"
            :data-layout-item="item.id"
            :data-chlorofil-card="item.id"
            :data-selected="selected.includes(item.id) ? 'true' : undefined"
            :class="calendarItem"
            @dragstart="drop.dragstart($event, item.id)"
            @dragend="drop.end"
            @click="shell.actions.focus(item.id)"
          >
            <Icon
              :icon="typeIconRef(item.node)"
              :px="12"
              icon-class="shrink-0"
              :resolver="shell.iconResolver"
            />
            <span class="min-w-0 truncate">{{ item.read.meta.title }}</span>
          </button>
          <span v-if="day.more > 0" data-day-more="" :class="calendarMore">
            {{ fill(strings.moreCards, { n: day.more }) }}
          </span>
        </div>
      </div>
    </div>
    <p v-if="undated" class="text-xs text-muted-foreground">{{ undated }}</p>
  </div>
</template>
