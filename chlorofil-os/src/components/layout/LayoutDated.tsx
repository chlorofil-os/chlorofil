import { type DragEvent, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  type CardId,
  type CardLayoutOptions,
  type CardNode,
  type JsonValue,
  selectDisplayNumber,
  selectNode,
  summaryNow,
  type WorkspaceState,
} from "@/core";
import { useCommandRegistry } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { CardThumbnail } from "@/components/card/CardThumbnail";
import { typeIconFor } from "@/components/typeIcon";
import { IconButton } from "@/components/ui";
import { CARD_MIME, carriedCard, whenDragEnds } from "@/shell-common/cardDrag";
import {
  boardLane,
  boardLaneCount,
  boardLanes,
  calendarDate,
  calendarDay,
  calendarGrid,
  calendarItem,
  calendarMore,
  calendarWeekday,
  timelineBar,
  timelineTrack,
} from "@/shell-common/classes";
import {
  boardLanes as lanesOf,
  calendarMonth,
  currentMonth,
  dropAllowed,
  dropCall,
  type LayoutItem,
  layoutValue,
  runLayoutCall,
  shiftMonth,
  timeline,
  todayOf,
  undatedText,
  valueText,
} from "@/shell-common/layouts";
import { fill } from "@/shell-common/strings";
import { tileGridFor, tileSpanIn } from "@/shell-common/tiles";

/** A drop target's handlers for a lane value or a day (spec 03-views §3.2). */
function useDropTarget(state: WorkspaceState, options: CardLayoutOptions | undefined) {
  const registry = useCommandRegistry();
  const dragged = useRef<CardId | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const end = () => {
    dragged.current = null;
    setOver(null);
  };
  const start = (e: DragEvent<HTMLElement>, id: CardId) => {
    dragged.current = id;
    whenDragEnds(e.nativeEvent, end);
    e.dataTransfer.setData(CARD_MIME, id);
    e.dataTransfer.effectAllowed = "move";
  };
  const capture = (e: DragEvent<HTMLElement>) => {
    const item = e.target instanceof Element ? e.target.closest("[data-layout-item]") : null;
    const id = item?.getAttribute("data-layout-item");
    if (!id) return;
    dragged.current = id;
    whenDragEnds(e.nativeEvent, end);
  };
  const target = (key: string, value: JsonValue, strings: CardActions["config"]["strings"]) => {
    const idOf = (e: DragEvent<HTMLElement>) => carriedCard(e.nativeEvent, dragged.current);
    return {
      "data-drop": over === key ? "true" : undefined,
      onDragOverCapture: (e: DragEvent<HTMLElement>) => {
        const id = idOf(e);
        if (!id) return;
        e.stopPropagation();
        if (dropAllowed(registry, state, id, options, value)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setOver(key);
        } else {
          e.dataTransfer.dropEffect = "none";
        }
      },
      onDragLeave: (e: DragEvent<HTMLElement>) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
          setOver((current) => (current === key ? null : current));
        }
      },
      onDropCapture: (e: DragEvent<HTMLElement>) => {
        const id = idOf(e);
        dragged.current = null;
        setOver(null);
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        const node = selectNode(state.tree, id);
        const call = node && dropCall({ id, node }, options, value);
        if (call) void runLayoutCall(registry, strings, call);
      },
    };
  };
  return { start, capture, target, end };
}

/**
 * A board item's tile (decision 211): one column (a lane is one tile wide) of the rows the board
 * gives it, 2 unless the mount's `tiles.scope.layouts` names `board`.
 */
function BoardTile({
  state,
  node,
  options,
  actions,
}: {
  state: WorkspaceState;
  node: CardNode;
  options: CardLayoutOptions | undefined;
  actions: CardActions;
}) {
  const { rows } = tileSpanIn(node, actions.config.tiles, tileGridFor("board", options), 1);
  return (
    <CardThumbnail
      node={node}
      number={selectDisplayNumber(state.tree, node.id)}
      actions={actions}
      cols={1}
      rows={rows}
    />
  );
}

/**
 * The `board` layout (spec 03-views §3.1, §3.2): a lane per value of `by` (the `lanes` order, else
 * the values found), the cards without one in "None"; each item a thumbnail tile. Dropping a tile
 * on another lane calls its type's `dropAction` with `{ value }` (no-drop while `checkCall`
 * refuses); a refusal at the call leaves the card where it was and posts a notice. Reordering
 * within a lane is not offered: drops inside the board never reach the tiles' own reorder.
 */
export function LayoutBoard({
  state,
  items,
  options,
  actions,
}: {
  state: WorkspaceState;
  items: readonly LayoutItem[];
  options: CardLayoutOptions | undefined;
  actions: CardActions;
}) {
  const { strings } = actions.config;
  const drop = useDropTarget(state, options);
  const lanes = lanesOf(state, items, options, strings);
  return (
    <div
      data-layout-board=""
      className={boardLanes}
      onDragStartCapture={drop.capture}
      onDragEndCapture={drop.end}
    >
      {lanes.map((lane) => (
        <section
          key={lane.key}
          data-lane={lane.key}
          aria-label={lane.label}
          className={boardLane}
          {...drop.target(lane.key, lane.value, strings)}
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <span className="min-w-0 truncate">{lane.label}</span>
            <span data-lane-count="" className={boardLaneCount}>
              {lane.items.length}
            </span>
          </h3>
          {lane.items.map((item) => (
            <div key={item.id} data-layout-item={item.id}>
              <BoardTile state={state} node={item.node} options={options} actions={actions} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/**
 * The `calendar` layout (spec 03-views §3.1): a row of weekday column headers, then the month
 * (Monday first) with each card's icon tile on the day of its `date`, three a day then "+N more";
 * today's date filled; previous and next month; cards without a date are counted under it. A
 * day is a drop target calling `dropAction` with the ISO date.
 */
export function LayoutCalendar({
  state,
  items,
  selected,
  options,
  actions,
}: {
  state: WorkspaceState;
  items: readonly LayoutItem[];
  /** The selected items (spec 03-views §3.3): drawn `data-selected`. */
  selected: readonly CardId[];
  options: CardLayoutOptions | undefined;
  actions: CardActions;
}) {
  const { strings } = actions.config;
  const [month, setMonth] = useState(() => currentMonth(new Date(summaryNow())));
  const drop = useDropTarget(state, options);
  const grid = calendarMonth(
    state,
    items,
    options?.date,
    month,
    undefined,
    todayOf(new Date(summaryNow())),
  );
  const undated = undatedText(strings, grid.undated);
  return (
    <div data-layout-calendar={month} className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <IconButton
          icon={ChevronLeft}
          label={strings.layoutPrevMonth}
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
        />
        <h3 className="min-w-40 text-center text-sm font-semibold text-foreground">{grid.label}</h3>
        <IconButton
          icon={ChevronRight}
          label={strings.layoutNextMonth}
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
        />
      </div>
      <div role="grid" aria-label={grid.label} className={calendarGrid}>
        <div role="row" className="contents">
          {grid.weekdays.map((name) => (
            <div key={name} role="columnheader" className={calendarWeekday}>
              {name}
            </div>
          ))}
        </div>
        {grid.weeks.map((week, w) => (
          <div key={w} role="row" className="contents">
            {week.map((day) => (
              <div
                key={day.day}
                role="gridcell"
                data-day={day.day}
                data-out={day.inMonth ? undefined : "true"}
                data-today={day.today ? "true" : undefined}
                aria-current={day.today ? "date" : undefined}
                className={calendarDay}
                {...drop.target(day.day, day.day, strings)}
              >
                <span className={calendarDate(day.today)}>{day.date}</span>
                {day.shown.map((item) => {
                  const Icon = typeIconFor(item.node);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      draggable
                      data-layout-item={item.id}
                      data-chlorofil-card={item.id}
                      data-selected={selected.includes(item.id) ? "true" : undefined}
                      className={calendarItem}
                      onDragStart={(e) => drop.start(e, item.id)}
                      onDragEnd={drop.end}
                      onClick={() => actions.focus(item.id)}
                    >
                      <Icon size={12} aria-hidden="true" className="shrink-0" />
                      <span className="min-w-0 truncate">{item.read.meta.title}</span>
                    </button>
                  );
                })}
                {day.more > 0 ? (
                  <span data-day-more="" className={calendarMore}>
                    {fill(strings.moreCards, { n: day.more })}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ))}
      </div>
      {undated ? <p className="text-xs text-muted-foreground">{undated}</p> : null}
    </div>
  );
}

/**
 * The `timeline` layout (spec 03-views §3.1): a row per card with a `start`, its bar from `start`
 * to `end` (one day without an `end`) placed in the range of all bars; cards without a start are
 * counted under it.
 */
export function LayoutTimeline({
  state,
  items,
  selected,
  options,
  actions,
}: {
  state: WorkspaceState;
  items: readonly LayoutItem[];
  /** The selected items (spec 03-views §3.3): drawn `data-selected`. */
  selected: readonly CardId[];
  options: CardLayoutOptions | undefined;
  actions: CardActions;
}) {
  const line = timeline(state, items, options?.start, options?.end);
  const undated = undatedText(actions.config.strings, line.undated);
  return (
    <div data-layout-timeline="" className="flex flex-col gap-1">
      {line.bars.length > 0 ? (
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>{line.from}</span>
          <span>{line.to}</span>
        </div>
      ) : null}
      {line.bars.map((bar) => (
        <div key={bar.item.id} className="flex items-center gap-3">
          <span className="w-40 shrink-0 truncate text-sm">{bar.item.read.meta.title}</span>
          <div className={timelineTrack}>
            <button
              type="button"
              data-layout-item={bar.item.id}
              data-chlorofil-card={bar.item.id}
              data-start={bar.start}
              data-end={bar.end}
              data-selected={selected.includes(bar.item.id) ? "true" : undefined}
              title={`${bar.start} – ${bar.end}`}
              className={timelineBar}
              style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
              onClick={() => actions.focus(bar.item.id)}
            >
              <span className="truncate">
                {valueText(state, layoutValue(state, bar.item, { meta: "title" }))}
              </span>
            </button>
          </div>
        </div>
      ))}
      {undated ? <p className="text-xs text-muted-foreground">{undated}</p> : null}
    </div>
  );
}
