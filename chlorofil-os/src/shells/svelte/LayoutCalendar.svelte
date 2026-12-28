<script lang="ts">
  /**
   * The `calendar` layout (spec 03-views §3.1), as the React shell's `LayoutCalendar`
   * (`data-layout-calendar` its month): previous and next month around the month's name, a row of
   * weekday column headers, then the month (Monday first) with each card's item on the day of its
   * `date` (`data-day`), three a day then "+N more" (`data-day-more`); today's date filled
   * (`data-today`, `aria-current="date"`); the cards without a date counted under it. An item is
   * a drag source and opens its card; a selected one is `data-selected`. A day is a drop target
   * calling `dropAction` with the ISO date (layouts.svelte.ts `useLayoutDrop`).
   */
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
  import { useLayoutDrop } from "./layouts.svelte";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";

  let {
    shell,
    state: workspaceState,
    items,
    selected,
    options,
  }: {
    shell: SvelteShell;
    state: WorkspaceState;
    items: readonly LayoutItem[];
    selected: readonly CardId[];
    options?: CardLayoutOptions | undefined;
  } = $props();
  const { strings } = shell.context.config;
  let month = $state(currentMonth(new Date(summaryNow())));
  const drop = useLayoutDrop(
    shell,
    () => workspaceState,
    () => options,
  );
  const grid = $derived(
    calendarMonth(workspaceState, items, options?.date, month, undefined, todayOf(new Date(summaryNow()))),
  );
  const undated = $derived(undatedText(strings, grid.undated));
  const shift = (by: number) => {
    month = shiftMonth(month, by);
  };
</script>

<div data-layout-calendar={month} class="flex flex-col gap-2">
  <div class="flex items-center gap-2">
    <IconButton
      icon="chevron-left"
      label={strings.layoutPrevMonth}
      resolver={shell.iconResolver}
      onclick={() => shift(-1)}
    />
    <h3 class="min-w-40 text-center text-sm font-semibold text-foreground">{grid.label}</h3>
    <IconButton
      icon="chevron-right"
      label={strings.layoutNextMonth}
      resolver={shell.iconResolver}
      onclick={() => shift(1)}
    />
  </div>
  <div role="grid" aria-label={grid.label} class={calendarGrid}>
    <div role="row" class="contents">
      {#each grid.weekdays as name (name)}
        <div role="columnheader" class={calendarWeekday}>{name}</div>
      {/each}
    </div>
    {#each grid.weeks as week, w (w)}
      <div role="row" class="contents">
        {#each week as day (day.day)}
          <div
            role="gridcell"
            data-day={day.day}
            data-out={day.inMonth ? undefined : "true"}
            data-today={day.today ? "true" : undefined}
            aria-current={day.today ? "date" : undefined}
            class={calendarDay}
            {...drop.target(day.day, day.day)}
          >
            <span class={calendarDate(day.today)}>{day.date}</span>
            {#each day.shown as item (item.id)}
              <button
                type="button"
                draggable="true"
                data-layout-item={item.id}
                data-chlorofil-card={item.id}
                data-selected={selected.includes(item.id) ? "true" : undefined}
                class={calendarItem}
                ondragstart={(event) => drop.dragstart(event, item.id)}
                ondragend={drop.end}
                onclick={() => shell.actions.focus(item.id)}
              >
                <Icon
                  icon={typeIconRef(item.node)}
                  px={12}
                  iconClass="shrink-0"
                  resolver={shell.iconResolver}
                />
                <span class="min-w-0 truncate">{item.read.meta.title}</span>
              </button>
            {/each}
            {#if day.more > 0}
              <span data-day-more="" class={calendarMore}>
                {fill(strings.moreCards, { n: day.more })}
              </span>
            {/if}
          </div>
        {/each}
      </div>
    {/each}
  </div>
  {#if undated}
    <p class="text-xs text-muted-foreground">{undated}</p>
  {/if}
</div>
