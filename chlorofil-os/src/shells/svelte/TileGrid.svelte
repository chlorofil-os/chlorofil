<script lang="ts">
  /**
   * A grid of child tiles, each at the span and shape `tileSpansIn` resolves for the columns and
   * breakpoint the grid has. The docked card's tile is its placeholder. A tile keeps keyboard focus
   * when a reorder moves its node.
   */
  import { type CardNode, DEFAULT_TILE_SPAN, type TileGrid } from "@/core";
  import { cn } from "@/lib/cn";
  import { tileGrid, tileGridPacking } from "@/shell-common/classes";
  import { useDockSlots } from "./dock.svelte";
  import type { SvelteShell } from "./shell";
  import { useKeptFocus, useTileGrid } from "./tiles.svelte";
  import CardThumbnail from "./CardThumbnail.svelte";
  import DockedTile from "./DockedTile.svelte";

  let {
    shell,
    grid,
    numberOf,
    nodes,
    gridClass = tileGrid,
  }: {
    shell: SvelteShell;
    grid: TileGrid;
    numberOf: (node: CardNode) => string;
    nodes: readonly CardNode[];
    gridClass?: string;
  } = $props();
  let el: HTMLElement | undefined = $state();
  const tiles = useTileGrid(
    shell,
    () => el,
    () => grid,
    () => nodes,
  );
  const spanAt = (i: number) => tiles.spans[i] ?? DEFAULT_TILE_SPAN;
  const dockSlotOf = useDockSlots(shell);
  useKeptFocus(
    () => el,
    () => nodes,
  );
</script>

<div
  bind:this={el}
  data-tile-grid=""
  data-packing={tiles.packing}
  data-fit={tiles.fit}
  class={cn(gridClass, tileGridPacking[tiles.packing])}
  style={tiles.style}
>
  {#each nodes as node, i (node.id)}
    {@const slot = dockSlotOf(node.id)}
    {#if slot}
      <DockedTile
        {shell}
        {node}
        number={numberOf(node)}
        cols={spanAt(i).cols}
        rows={spanAt(i).rows}
        position={slot}
      />
    {:else}
      <CardThumbnail
        {shell}
        {node}
        number={numberOf(node)}
        cols={spanAt(i).cols}
        rows={spanAt(i).rows}
        shape={spanAt(i).shape}
        breakpoint={spanAt(i).breakpoint}
        grid={tiles.grid}
      />
    {/if}
  {/each}
</div>
