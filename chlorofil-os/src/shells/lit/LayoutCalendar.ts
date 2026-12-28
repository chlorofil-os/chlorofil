/**
 * The `calendar` layout (spec 03-views §3.1), `<chlorofil-lit-layout-calendar>`, as the Solid
 * shell's `LayoutCalendar` (`data-layout-calendar` its month): previous and next month around the
 * month's name, a row of weekday column headers, then the month (Monday first) with each card's
 * item on the day of its `date` (`data-day`), three a day then "+N more" (`data-day-more`); today's
 * date filled (`data-today`, `aria-current="date"`); the cards without a date counted under it. An
 * item is a drag source and opens its card; a selected one is `data-selected`. A day is a drop
 * target calling `dropAction` with the ISO date (layoutState.ts `LayoutDrop`).
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { type CardId, type CardLayoutOptions, summaryNow, type WorkspaceState } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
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
import { iconButton, iconSpan } from "./controls";
import { ShellElement } from "./element";
import { LayoutDrop } from "./layoutState";
import type { LitShell } from "./shell";

export class LitLayoutCalendar extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    items: { attribute: false },
    selected: { attribute: false },
    options: { attribute: false },
    month: { state: true },
  };

  declare shell: LitShell;
  declare items: readonly LayoutItem[];
  declare selected: readonly CardId[];
  declare options: CardLayoutOptions | undefined;
  declare month: string;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private drop: LayoutDrop | undefined;

  constructor() {
    super();
    this.month = currentMonth(new Date(summaryNow()));
  }

  override connectedCallback(): void {
    if (!this.state) {
      this.state = new WorkspaceController(this, this.shell.context.store, (now) => now);
      this.drop = new LayoutDrop(this, this.shell);
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    const drop = this.drop;
    if (!state || !drop) return nothing;
    drop.state = state;
    drop.options = this.options;
    const shell = this.shell;
    const { strings } = shell.context.config;
    const grid = calendarMonth(
      state,
      this.items,
      this.options?.date,
      this.month,
      undefined,
      todayOf(new Date(summaryNow())),
    );
    const undated = undatedText(strings, grid.undated);
    return html`<div data-layout-calendar=${this.month} class="flex flex-col gap-2">
      <div class="flex items-center gap-2">
        ${iconButton({
          icon: "chevron-left",
          label: strings.layoutPrevMonth,
          resolver: shell.iconResolver,
          onPress: () => {
            this.month = shiftMonth(this.month, -1);
          },
        })}
        <h3 class="min-w-40 text-center text-sm font-semibold text-foreground">${grid.label}</h3>
        ${iconButton({
          icon: "chevron-right",
          label: strings.layoutNextMonth,
          resolver: shell.iconResolver,
          onPress: () => {
            this.month = shiftMonth(this.month, 1);
          },
        })}
      </div>
      <div role="grid" aria-label=${grid.label} class=${calendarGrid}>
        <div role="row" class="contents">
          ${grid.weekdays.map(
            (name) => html`<div role="columnheader" class=${calendarWeekday}>${name}</div>`,
          )}
        </div>
        ${grid.weeks.map(
          (week) =>
            html`<div role="row" class="contents">
              ${week.map((day) => {
                const target = drop.target(day.day, day.day);
                return html`<div
                  role="gridcell"
                  data-day=${day.day}
                  data-out=${day.inMonth ? nothing : "true"}
                  data-today=${day.today ? "true" : nothing}
                  aria-current=${day.today ? "date" : nothing}
                  class=${calendarDay}
                  data-drop=${target.over ? "true" : nothing}
                  @dragover=${target.dragover}
                  @dragleave=${target.dragleave}
                  @drop=${target.drop}
                >
                  <span class=${calendarDate(day.today)}>${day.date}</span>
                  ${day.shown.map(
                    (item) =>
                      html`<button
                        type="button"
                        draggable="true"
                        data-layout-item=${item.id}
                        data-chlorofil-card=${item.id}
                        data-selected=${this.selected.includes(item.id) ? "true" : nothing}
                        class=${calendarItem}
                        @dragstart=${(event: DragEvent) => {
                          drop.dragstart(event, item.id);
                        }}
                        @dragend=${drop.end}
                        @click=${() => {
                          shell.actions.focus(item.id);
                        }}
                      >
                        ${iconSpan(typeIconRef(item.node), 12, "shrink-0", shell.iconResolver)}
                        <span class="min-w-0 truncate">${item.read.meta.title}</span>
                      </button>`,
                  )}
                  ${day.more > 0
                    ? html`<span data-day-more="" class=${calendarMore}
                        >${fill(strings.moreCards, { n: day.more })}</span
                      >`
                    : nothing}
                </div>`;
              })}
            </div>`,
        )}
      </div>
      ${undated ? html`<p class="text-xs text-muted-foreground">${undated}</p>` : nothing}
    </div>`;
  }
}
