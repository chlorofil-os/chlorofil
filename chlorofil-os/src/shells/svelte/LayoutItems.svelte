<script lang="ts">
  /**
   * The items of a `grid`, `icons`, `list` or `table` layout, or of one of its groups (spec
   * 03-views §3.1), for `CardLayout.svelte`. `grid`: the non-leaf items as a grid of thumbnails,
   * numbered as the tree numbers them (a bin's items as `data-bin-tile` thumbnails captioned with
   * their facts, decision 198), the leaf cards as rows under it (decision 156); `hostGrid` is the
   * card's own grid of its children (on the stage, or the dock's one column with `docked`); on the
   * stage it mounts the first `tileLimit` tiles (a zoom's first render, spec 05-shell §10).
   * `icons`: every item a `CardIconCell` (decision 209). `list`: `LayoutRows`. `table`:
   * `LayoutTable`. `canvas`: `CanvasLayout` (decision 254), the leaf rows under it.
   */
  import {
    type CardNode,
    childNumber,
    type LayoutSpec,
    liveIndexOf,
    selectDisplayNumber,
    selectNode,
    type WorkspaceState,
  } from "@/core";
  import { childIconOf } from "@/shell-common/childIcons";
  import { binDetails } from "@/shell-common/binFacts";
  import { canvasOptions } from "@/shell-common/canvas";
  import { binTileGrid, dockGrid, layoutIconGrid, tileGrid } from "@/shell-common/classes";
  import type { LayoutItem, TableColumn } from "@/shell-common/layouts";
  import { inSelection } from "@/shell-common/selection";
  import { tileGridFor } from "@/shell-common/tiles";
  import type { LayoutSelection } from "./layouts.svelte";
  import type { SvelteShell } from "./shell";
  import CanvasLayout from "./CanvasLayout.svelte";
  import CardIconCell from "./CardIconCell.svelte";
  import CardThumbnail from "./CardThumbnail.svelte";
  import LayoutRows from "./LayoutRows.svelte";
  import LayoutTable from "./LayoutTable.svelte";
  import TileGrid from "./TileGrid.svelte";

  let {
    shell,
    state,
    ownerId,
    spec,
    items,
    label,
    query = false,
    selection,
    columns = [],
    hostGrid = false,
    docked = false,
    tileLimit = Number.POSITIVE_INFINITY,
  }: {
    shell: SvelteShell;
    state: WorkspaceState;
    ownerId: string;
    spec: LayoutSpec;
    items: readonly LayoutItem[];
    label: string;
    query?: boolean;
    selection: LayoutSelection;
    columns?: readonly TableColumn[];
    hostGrid?: boolean;
    docked?: boolean;
    tileLimit?: number;
  } = $props();
  const { strings } = shell.context.config;
  const tileItems = $derived(items.filter((item) => !item.leaf));
  const tiles = $derived.by(() => {
    const nodes = tileItems.map((item) => item.node);
    return hostGrid && !docked ? nodes.slice(0, tileLimit) : nodes;
  });
  const leaves = $derived(items.filter((item) => item.leaf));
  const binned = $derived(tileItems.some((item) => item.bin));
  const inDock = $derived(hostGrid && docked);
  const grid = $derived(tileGridFor(spec.layout, spec.options, inDock));
  const gridClass = $derived(inDock ? dockGrid : tileGrid);
  const numberOf = (node: CardNode) => {
    const { tree } = state;
    const owner = selectNode(tree, ownerId);
    const index = owner ? liveIndexOf(owner, node) : -1;
    return index < 0
      ? selectDisplayNumber(tree, node.id)
      : childNumber(selectDisplayNumber(tree, ownerId), index);
  };
  const factsOf = (item: LayoutItem) =>
    item.bin ? binDetails(strings, item.bin.item, item.bin.archive) : "";
  const iconOf = (item: LayoutItem) =>
    childIconOf(shell, state.tree, item.node, selectDisplayNumber(state.tree, item.id));
</script>

{#if spec.layout === "grid"}
  {#if tiles.length > 0}
    {#if binned}
      <div class={binTileGrid}>
        {#each tileItems as item (item.id)}
          <div data-bin-tile={item.id} class="flex min-w-0 flex-col gap-1">
            <CardThumbnail
              {shell}
              node={item.node}
              number={selectDisplayNumber(state.tree, item.id)}
            />
            {#if factsOf(item)}
              <p
                data-bin-facts=""
                class="truncate px-1 text-xs text-muted-foreground"
                title={factsOf(item)}
              >
                {factsOf(item)}
              </p>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <TileGrid {shell} {grid} nodes={tiles} {numberOf} {gridClass} />
    {/if}
  {/if}
  {#if leaves.length > 0}
    <LayoutRows {shell} items={leaves} {label} {selection} {query} />
  {/if}
{:else if spec.layout === "canvas"}
  <CanvasLayout {shell} workspace={state} nodes={tileItems.map((item) => item.node)} options={canvasOptions(state, ownerId, spec)} />
  {#if leaves.length > 0}
    <LayoutRows {shell} items={leaves} {label} {selection} {query} />
  {/if}
{:else if spec.layout === "icons"}
  <div data-layout-icons="" class={layoutIconGrid}>
    {#each items as item (item.id)}
      <CardIconCell
        {shell}
        icon={iconOf(item)}
        item
        selected={inSelection(state, item.id)}
      />
    {/each}
  </div>
{:else if spec.layout === "list"}
  <LayoutRows {shell} {items} {label} {selection} {query} />
{:else if spec.layout === "table"}
  <LayoutTable {shell} {state} {items} {columns} {selection} {label} />
{/if}
