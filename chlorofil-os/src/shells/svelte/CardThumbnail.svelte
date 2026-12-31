<script lang="ts">
  /**
   * A child of the focused card as a tile (spec 02-card-types §1): its bar, the type's thumbnail
   * view and the resize handle. It is a drop target, a drag source while the card may move or copy,
   * and the focus target when zooming out of this card. Leaving, it holds its exit copy.
   */
  import {
    type CardNode,
    DEFAULT_TILE_SPAN,
    liveChildren,
    type TileGrid,
    type TileShape,
    tileSizeClass,
  } from "@/core";
  import { cn } from "@/lib/cn";
  import {
    nestRing,
    tile,
    tileBody,
    tileCount,
    tileFrame,
    tileGridItem,
    tileHeader,
    tileShapeFrame,
    tileTitle,
    trashRing,
  } from "@/shell-common/classes";
  import { useTileDrag } from "./drag.svelte";
  import { useExitCopy } from "./motion.svelte";
  import type { SvelteShell } from "./shell";
  import { tileSpanAttrs, useTileBar } from "./tiles.svelte";
  import {
    contextMenuHandlers,
    type TitleRef,
    useTitleEditable,
    useTitleBinding,
  } from "./toolbar.svelte";
  import CardLeading from "./CardLeading.svelte";
  import CardToolbar from "./CardToolbar.svelte";
  import EditableText from "./EditableText.svelte";
  import CardView from "./CardView.svelte";
  import IconGrid from "./IconGrid.svelte";
  import TileResizeHandle from "./TileResizeHandle.svelte";
  import TrashDropOverlay from "./TrashDropOverlay.svelte";

  let {
    shell,
    node,
    number,
    cols = DEFAULT_TILE_SPAN.cols,
    rows = DEFAULT_TILE_SPAN.rows,
    shape = "rect",
    breakpoint,
    grid,
    frameClass,
  }: {
    shell: SvelteShell;
    node: CardNode;
    number: string;
    cols?: number;
    rows?: number;
    shape?: TileShape | undefined;
    breakpoint?: string | undefined;
    grid?: TileGrid | undefined;
    frameClass?: string | undefined;
  } = $props();
  const span = $derived({ cols, rows, shape, ...(breakpoint ? { breakpoint } : {}) });
  const size = $derived(tileSizeClass(span));
  const spanAttrs = $derived(tileSpanAttrs(span));
  const tileBar = useTileBar(
    shell,
    () => node,
    () => number,
  );
  const count = $derived(liveChildren(node).length);
  const ids = { number: `${node.id}-tile-number`, title: `${node.id}-tile-title` };
  let title: TitleRef | undefined = $state();
  useTitleBinding(
    shell,
    () => node.id,
    () => title,
  );
  const titleEditable = useTitleEditable(shell, () => node);
  const { strings } = shell.context.config;
  const menuTriggers = contextMenuHandlers(shell, () => node.id);
  const rename = (value: string) => shell.actions.rename(node.id, value);
  const drag = useTileDrag(shell, () => node.id);
  let frame: HTMLElement | undefined = $state();
  useExitCopy(() => frame);
</script>

<article
  bind:this={frame}
  data-chlorofil-card={node.id}
  aria-labelledby={tileBar.bar.number ? `${ids.number} ${ids.title}` : ids.title}
  tabindex="-1"
  data-selected={tileBar.selected ? "true" : undefined}
  data-dragging={drag.dragging ? "true" : undefined}
  draggable={drag.movable ? "true" : "false"}
  class={cn(
    tile,
    tileFrame,
    tileGridItem,
    tileShapeFrame[shape],
    drag.nesting && nestRing,
    drag.trashing && trashRing,
    frameClass,
  )}
  {...spanAttrs}
  {...menuTriggers}
  {...drag.listeners}
>
  <header class={tileHeader}>
    <CardLeading
      {shell}
      {node}
      number={tileBar.bar.number}
      numberId={ids.number}
      uid={tileBar.bar.uid}
      subtle
      danger={drag.trashing}
    />
    <div data-no-drag="" data-tile-title="" class={tileTitle}>
      <EditableText
        bind:this={title}
        textId={ids.title}
        value={node.title}
        editable={titleEditable.current}
        label={strings.titleLabel}
        hint={strings.clickToRename}
        onchange={rename}
      />
    </div>
    {#if count > 0}
      <span data-tile-count="" title={tileBar.countText(count)} class={tileCount}>
        <span aria-hidden="true">{count}</span>
        <span class="sr-only">{tileBar.countText(count)}</span>
      </span>
    {/if}
    <CardToolbar {shell} {node} size="thumbnail" />
  </header>
  <div class={tileBody[size]}>
    <CardView {shell} {node} size="thumbnail" tile={span}>
      {#snippet icons(box)}
        <IconGrid {shell} parent={node} parentNumber={number} {size} tile={box} />
      {/snippet}
    </CardView>
  </div>
  <TileResizeHandle {shell} {node} {span} {grid} />
  {#if drag.trashing}
    <TrashDropOverlay label={strings.dropToTrash} />
  {/if}
</article>
