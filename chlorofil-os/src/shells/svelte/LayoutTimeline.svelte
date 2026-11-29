<script lang="ts">
  /**
   * The `timeline` layout (spec 03-views §3.1), as the React shell's `LayoutTimeline`
   * (`data-layout-timeline`): the range's first and last day, then a row per card with a `start`,
   * its title and its bar (`data-start`, `data-end`) from `start` to `end` (one day without an
   * `end`) placed in the range of all bars, opening its card; a selected one is `data-selected`.
   * The cards without a start are counted under it.
   */
  import type { CardId, CardLayoutOptions, WorkspaceState } from "@/core";
  import { timelineBar, timelineTrack } from "@/shell-common/classes";
  import {
    type LayoutItem,
    layoutValue,
    timeline,
    undatedText,
    valueText,
  } from "@/shell-common/layouts";
  import type { SvelteShell } from "./shell";

  let {
    shell,
    state,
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
  const line = $derived(timeline(state, items, options?.start, options?.end));
  const undated = $derived(undatedText(strings, line.undated));
  const barText = (item: LayoutItem) =>
    valueText(state, layoutValue(state, item, { meta: "title" }));
</script>

<div data-layout-timeline="" class="flex flex-col gap-1">
  {#if line.bars.length > 0}
    <div class="flex justify-between text-[11px] text-muted-foreground">
      <span>{line.from}</span>
      <span>{line.to}</span>
    </div>
  {/if}
  {#each line.bars as bar (bar.item.id)}
    <div class="flex items-center gap-3">
      <span class="w-40 shrink-0 truncate text-sm">{bar.item.read.meta.title}</span>
      <div class={timelineTrack}>
        <button
          type="button"
          data-layout-item={bar.item.id}
          data-chlorofil-card={bar.item.id}
          data-start={bar.start}
          data-end={bar.end}
          data-selected={selected.includes(bar.item.id) ? "true" : undefined}
          title={`${bar.start} – ${bar.end}`}
          class={timelineBar}
          style:left={`${bar.left}%`}
          style:width={`${bar.width}%`}
          onclick={() => shell.actions.focus(bar.item.id)}
        >
          <span class="truncate">{barText(bar.item)}</span>
        </button>
      </div>
    </div>
  {/each}
  {#if undated}
    <p class="text-xs text-muted-foreground">{undated}</p>
  {/if}
</div>
