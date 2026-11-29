<script lang="ts">
  /**
   * The docked card's tile in its parent's grid (spec 05-shell §1.4, 10-shell-conformance §3.3),
   * as the React shell's `DockedTile`: a placeholder (`data-docked-tile`), never a second live
   * view. Its frame keeps the thumbnail's span and its one bar (number and title, not editable,
   * the `⋮`); the body (dimmed, a "Docked" badge) is the "Show in dock" button,
   * `workspace.nav.focus` on the docked card, which moves keyboard focus into the dock.
   * Right-click, Shift+F10 or the ContextMenu key and long-press open its card menu, which offers
   * Undock. It is a drop target, never a drag source (spec 03-views §4, plan decision 94): ringed
   * while a drop would nest into the docked card. Leaving, it holds its exit copy
   * (motion.svelte.ts).
   */
  import { type CardNode, DEFAULT_TILE_SPAN, type DockPosition } from "@/core";
  import { cn } from "@/lib/cn";
  import {
    dockedTileTitle,
    focusRing,
    nestRing,
    tile,
    tileFrame,
    tileGridItem,
    tileHeader,
    trashRing,
  } from "@/shell-common/classes";
  import { useTileDrag } from "./drag.svelte";
  import { useExitCopy } from "./motion.svelte";
  import type { SvelteShell } from "./shell";
  import { tileSpanAttrs, useTileBar } from "./tiles.svelte";
  import { contextMenuHandlers } from "./toolbar.svelte";
  import CardLeading from "./CardLeading.svelte";
  import CardMenuButton from "./CardMenuButton.svelte";
  import Icon from "./Icon.svelte";
  import TrashDropOverlay from "./TrashDropOverlay.svelte";

  let {
    shell,
    node,
    number,
    cols = DEFAULT_TILE_SPAN.cols,
    rows = DEFAULT_TILE_SPAN.rows,
    position = "side",
  }: {
    shell: SvelteShell;
    node: CardNode;
    number: string;
    cols?: number;
    rows?: number;
    position?: DockPosition;
  } = $props();
  const spanAttrs = $derived(tileSpanAttrs({ cols, rows }));
  const tileBar = useTileBar(
    shell,
    () => node,
    () => number,
  );
  const uid = $props.id();
  const ids = { title: `${uid}-title`, badge: `${uid}-badge` };
  const { strings } = shell.context.config;
  const menuTriggers = contextMenuHandlers(shell, () => node.id);
  const drag = useTileDrag(shell, () => node.id, { source: false });
  const body = cn(
    "flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground opacity-70 hover:opacity-100",
    focusRing,
    "focus-visible:ring-inset",
  );
  let frame: HTMLElement | undefined = $state();
  useExitCopy(() => frame);
</script>

<article
  bind:this={frame}
  data-chlorofil-card={node.id}
  data-docked-tile=""
  data-selected={tileBar.selected ? "true" : undefined}
  aria-labelledby={`${ids.title} ${ids.badge}`}
  tabindex="-1"
  {...spanAttrs}
  {...menuTriggers}
  {...drag.listeners}
  class={cn(
    tile,
    tileFrame,
    tileGridItem,
    "bg-muted/40",
    drag.nesting && nestRing,
    drag.trashing && trashRing,
  )}
>
  <header class={tileHeader}>
    <CardLeading
      {shell}
      {node}
      number={tileBar.bar.number}
      uid={tileBar.bar.uid}
      subtle
      danger={drag.trashing}
    />
    <span id={ids.title} data-tile-title="" class={dockedTileTitle}>{node.title}</span>
    <div class="ml-auto flex shrink-0 items-center">
      <CardMenuButton {shell} cardId={node.id} size="xs" />
    </div>
  </header>
  <button
    type="button"
    class={body}
    aria-label={strings.showInDock}
    onclick={() => shell.actions.focus(node.id)}
  >
    <Icon
      icon={{ name: position === "bottom" ? "panel-bottom" : "panel-right" }}
      px={24}
      resolver={shell.iconResolver}
    />
    <span id={ids.badge} class="rounded-full border border-border px-2 py-0.5 text-xs font-medium"
      >{strings.docked}</span
    >
  </button>
  {#if drag.trashing}
    <TrashDropOverlay label={strings.dropToTrash} />
  {/if}
</article>
