<script lang="ts">
  /**
   * What `ctx.mountChildIcons` renders: the children that fit a thumbnail as icon cells, `list` rows or a `table`, as
   * the parent's type says (`childPreview`), then "+N more".
   */
  import type { CardNode, ThumbnailSize, TileBox } from "@/core";
  import {
    cardIconGrid,
    cardIconMore,
    cardPreviewColumn,
    cardPreviewHead,
    cardPreviewList,
    cardPreviewMore,
    cardPreviewTable,
  } from "@/shell-common/classes";
  import { cn } from "@/lib/cn";
  import { fill } from "@/shell-common/strings";
  import { styleText } from "@/shell-common/styleText";
  import type { SvelteShell } from "./shell";
  import { useIconGrid } from "./tiles.svelte";
  import CardIconCell from "./CardIconCell.svelte";
  import PreviewRow from "./PreviewRow.svelte";

  let {
    shell,
    parent,
    parentNumber,
    size,
    tile,
  }: {
    shell: SvelteShell;
    parent: CardNode;
    parentNumber: string;
    size: ThumbnailSize;
    tile?: TileBox | undefined;
  } = $props();
  const { strings } = shell.context.config;
  const more = (n: number) => fill(strings.moreCards, { n });
  const state = useIconGrid(
    shell,
    () => parent,
    () => parentNumber,
    () => size,
    () => tile,
  );
  const grid = $derived(state.current);
</script>

{#if grid.preview === "list"}
  <div data-child-preview="list" class={cardPreviewList}>
    {#each grid.fold.shown as icon (icon.node.id)}
      <PreviewRow {shell} {icon} />
    {/each}
    {#if grid.fold.more > 0}
      <p class={cardPreviewMore}>{more(grid.fold.more)}</p>
    {/if}
  </div>
{:else if grid.preview === "table"}
  <div data-child-preview="table" class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <table class={cardPreviewTable}>
      <thead>
        <tr>
          <th scope="col" class={cn(cardPreviewHead, cardPreviewColumn.title)}>
            {strings.previewTitle}
          </th>
          <th scope="col" class={cn(cardPreviewHead, cardPreviewColumn.type)}>
            {strings.previewType}
          </th>
          <th scope="col" class={cn(cardPreviewHead, cardPreviewColumn.changed)}>
            {strings.previewChanged}
          </th>
        </tr>
      </thead>
      <tbody>
        {#each grid.fold.shown as icon (icon.node.id)}
          <PreviewRow {shell} {icon} table />
        {/each}
      </tbody>
    </table>
    {#if grid.fold.more > 0}
      <p class={cardPreviewMore}>{more(grid.fold.more)}</p>
    {/if}
  </div>
{:else}
  <div class="flex h-full flex-col">
    <div class={cardIconGrid} style={styleText(grid.style)}>
      {#each grid.fold.shown as icon (icon.node.id)}
        <CardIconCell {shell} {icon} />
      {/each}
      {#if grid.fold.more > 0}
        <p class={cardIconMore}>{more(grid.fold.more)}</p>
      {/if}
    </div>
  </div>
{/if}
