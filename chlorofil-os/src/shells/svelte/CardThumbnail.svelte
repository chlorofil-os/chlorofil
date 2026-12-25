<script lang="ts">
  /**
   * A child of the focused card as a tile (spec 02-card-types §1: thumbnail size, from depth), as
   * the React shell's `CardThumbnail`: one bar (decision 181: type icon, subtle number, summary
   * badge, the title, editable in place, the rollup count, the card toolbar on demand), the type's
   * thumbnail view as its body with `ctx.tile` its span and view box (decision 215) and the
   * shell's child icons when the view asks, and the corner resize handle in a grid that allows it
   * (spec 05-shell §1.6). Its box follows its span (`data-tile-span`, `data-tile-size`, decision
   * 211); a card in the multi-selection is `data-selected`. It is the focus target when zooming
   * out of this card (spec 05-shell §2.1). Right-click, Shift+F10 or the ContextMenu key and
   * long-press open its card menu (spec 05-shell §3). It is a drag source while the card may move
   * or copy and a drop target (spec 03-views §4, drag.svelte.ts `useTileDrag`): faded while
   * dragged (`data-dragging`), ringed while a drop would nest into it, the trash highlight while a
   * drop would move the card to it, the trash. Leaving, it holds its exit copy (motion.svelte.ts).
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
    useCapabilities,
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
  const caps = useCapabilities(shell, () => node);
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
        editable={caps.current.canRename}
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
