/**
 * The `timeline` layout (spec 03-views §3.1): a row per card with a `start`, its bar placed in the
 * range of all bars, and the count of cards without a start under them.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Show } from "solid-js";
import type { CardId, CardLayoutOptions, WorkspaceState } from "@/core";
import { timelineBar, timelineTrack } from "@/shell-common/classes";
import {
  type LayoutItem,
  layoutValue,
  timeline,
  undatedText,
  valueText,
} from "@/shell-common/layouts";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";

export function LayoutTimeline(props: {
  shell: SolidShell;
  state: WorkspaceState;
  items: readonly LayoutItem[];
  selected: readonly CardId[];
  options?: CardLayoutOptions | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const line = createMemo(() =>
    timeline(props.state, props.items, props.options?.start, props.options?.end),
  );
  const undated = createMemo(() => undatedText(strings, line().undated));
  const barText = (item: LayoutItem) =>
    valueText(props.state, layoutValue(props.state, item, { meta: "title" }));
  return (
    <div data-layout-timeline="" class="flex flex-col gap-1">
      <Show when={line().bars.length > 0}>
        <div class="flex justify-between text-[11px] text-muted-foreground">
          <span>{line().from}</span>
          <span>{line().to}</span>
        </div>
      </Show>
      <KeyedFor each={line().bars} by={(bar) => bar.item.id}>
        {(bar) => (
          <div class="flex items-center gap-3">
            <span class="w-40 shrink-0 truncate text-sm">{bar().item.read.meta.title}</span>
            <div class={timelineTrack}>
              <button
                type="button"
                data-layout-item={bar().item.id}
                data-chlorofil-card={bar().item.id}
                data-start={bar().start}
                data-end={bar().end}
                data-selected={props.selected.includes(bar().item.id) ? "true" : undefined}
                title={`${bar().start} – ${bar().end}`}
                class={timelineBar}
                style={{ left: `${bar().left}%`, width: `${bar().width}%` }}
                on:click={() => shell.actions.focus(bar().item.id)}
              >
                <span class="truncate">{barText(bar().item)}</span>
              </button>
            </div>
          </div>
        )}
      </KeyedFor>
      <Show when={undated()}>
        <p class="text-xs text-muted-foreground">{undated()}</p>
      </Show>
    </div>
  );
}
