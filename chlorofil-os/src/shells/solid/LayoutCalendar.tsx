/**
 * The `calendar` layout (spec 03-views §3.1), as the React shell's `LayoutCalendar`
 * (`data-layout-calendar` its month): previous and next month around the month's name, a row of
 * weekday column headers, then the month (Monday first) with each card's item on the day of its
 * `date` (`data-day`), three a day then "+N more" (`data-day-more`); today's date filled
 * (`data-today`, `aria-current="date"`); the cards without a date counted under it. An item is
 * a drag source and opens its card; a selected one is `data-selected`. A day is a drop target
 * calling `dropAction` with the ISO date (layouts.ts `useLayoutDrop`).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, For, type JSX, Show, untrack } from "solid-js";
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
import { KeyedFor } from "./dom";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { useLayoutDrop } from "./layouts";
import type { SolidShell } from "./shell";

export function LayoutCalendar(props: {
  shell: SolidShell;
  state: WorkspaceState;
  items: readonly LayoutItem[];
  selected: readonly CardId[];
  options?: CardLayoutOptions | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const [month, setMonth] = createSignal(currentMonth(new Date(summaryNow())));
  const drop = useLayoutDrop(
    shell,
    () => props.state,
    () => props.options,
  );
  const grid = createMemo(() =>
    calendarMonth(
      props.state,
      props.items,
      props.options?.date,
      month(),
      undefined,
      todayOf(new Date(summaryNow())),
    ),
  );
  const undated = createMemo(() => undatedText(strings, grid().undated));
  const shift = (by: number) => {
    setMonth((m) => shiftMonth(m, by));
  };
  return (
    <div data-layout-calendar={month()} class="flex flex-col gap-2">
      <div class="flex items-center gap-2">
        <IconButton
          icon="chevron-left"
          label={strings.layoutPrevMonth}
          resolver={shell.iconResolver}
          onPress={() => shift(-1)}
        />
        <h3 class="min-w-40 text-center text-sm font-semibold text-foreground">{grid().label}</h3>
        <IconButton
          icon="chevron-right"
          label={strings.layoutNextMonth}
          resolver={shell.iconResolver}
          onPress={() => shift(1)}
        />
      </div>
      <div role="grid" aria-label={grid().label} class={calendarGrid}>
        <div role="row" class="contents">
          <For each={grid().weekdays}>
            {(name) => (
              <div role="columnheader" class={calendarWeekday}>
                {name}
              </div>
            )}
          </For>
        </div>
        <KeyedFor each={grid().weeks} by={(week) => week[0]?.day ?? ""}>
          {(week) => (
            <div role="row" class="contents">
              <KeyedFor each={week()} by={(day) => day.day}>
                {(day) => (
                  <div
                    role="gridcell"
                    data-day={day().day}
                    data-out={day().inMonth ? undefined : "true"}
                    data-today={day().today ? "true" : undefined}
                    aria-current={day().today ? "date" : undefined}
                    class={calendarDay}
                    {...untrack(() => drop.target(day().day, day().day))}
                  >
                    <span class={calendarDate(day().today)}>{day().date}</span>
                    <KeyedFor each={day().shown} by={(item) => item.id}>
                      {(item) => (
                        <button
                          type="button"
                          draggable={true}
                          data-layout-item={item().id}
                          data-chlorofil-card={item().id}
                          data-selected={props.selected.includes(item().id) ? "true" : undefined}
                          class={calendarItem}
                          on:dragstart={(event) => drop.dragstart(event, item().id)}
                          on:dragend={drop.end}
                          on:click={() => shell.actions.focus(item().id)}
                        >
                          <Icon
                            icon={typeIconRef(item().node)}
                            px={12}
                            iconClass="shrink-0"
                            resolver={shell.iconResolver}
                          />
                          <span class="min-w-0 truncate">{item().read.meta.title}</span>
                        </button>
                      )}
                    </KeyedFor>
                    <Show when={day().more > 0}>
                      <span data-day-more="" class={calendarMore}>
                        {fill(strings.moreCards, { n: day().more })}
                      </span>
                    </Show>
                  </div>
                )}
              </KeyedFor>
            </div>
          )}
        </KeyedFor>
      </div>
      <Show when={undated()}>
        <p class="text-xs text-muted-foreground">{undated()}</p>
      </Show>
    </div>
  );
}
