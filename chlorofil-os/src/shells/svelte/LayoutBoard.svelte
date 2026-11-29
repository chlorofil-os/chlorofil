<script lang="ts">
  /**
   * The `board` layout (spec 03-views §3.1, §3.2), as the React shell's `LayoutBoard`: a lane
   * (`data-lane`) per value of `by` (the `lanes` order, else the values found), the cards without
   * one in "None", each heading with its count; each item a thumbnail tile one column wide
   * (decision 211), as many rows as the board gives it. Dropping a tile on another lane calls its
   * type's `dropAction` with `{ value }` (no-drop while `checkCall` refuses, layouts.svelte.ts
   * `useLayoutDrop`); a refusal at the call leaves the card where it was and posts a notice.
   * Reordering within a lane is not offered.
   */
  import {
    type CardLayoutOptions,
    type CardNode,
    selectDisplayNumber,
    type WorkspaceState,
  } from "@/core";
  import { boardLane, boardLaneCount, boardLanes } from "@/shell-common/classes";
  import { boardLanes as lanesOf, type LayoutItem } from "@/shell-common/layouts";
  import { tileGridFor, tileSpanIn } from "@/shell-common/tiles";
  import { useLayoutDrop } from "./layouts.svelte";
  import type { SvelteShell } from "./shell";
  import CardThumbnail from "./CardThumbnail.svelte";

  let {
    shell,
    state,
    items,
    options,
  }: {
    shell: SvelteShell;
    state: WorkspaceState;
    items: readonly LayoutItem[];
    options?: CardLayoutOptions | undefined;
  } = $props();
  const { config } = shell.context;
  const drop = useLayoutDrop(
    shell,
    () => state,
    () => options,
  );
  const lanes = $derived(lanesOf(state, items, options, config.strings));
  const grid = $derived(tileGridFor("board", options));
  const rowsOf = (node: CardNode) => tileSpanIn(node, config.tiles, grid, 1).rows;
</script>

<div
  data-layout-board=""
  class={boardLanes}
  ondragstartcapture={drop.capture}
  ondragendcapture={drop.end}
>
  {#each lanes as lane (lane.key)}
    <section
      data-lane={lane.key}
      aria-label={lane.label}
      class={boardLane}
      {...drop.target(lane.key, lane.value)}
    >
      <h3 class="flex items-center gap-2 text-sm font-semibold text-foreground">
        <span class="min-w-0 truncate">{lane.label}</span>
        <span data-lane-count="" class={boardLaneCount}>{lane.items.length}</span>
      </h3>
      {#each lane.items as item (item.id)}
        <div data-layout-item={item.id}>
          <CardThumbnail
            {shell}
            node={item.node}
            number={selectDisplayNumber(state.tree, item.id)}
            cols={1}
            rows={rowsOf(item.node)}
          />
        </div>
      {/each}
    </section>
  {/each}
</div>
