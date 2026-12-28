<script lang="ts">
  /**
   * A tile's resize handle (spec 05-shell §1.6, DS §2.4.2): the corner grip shell-common
   * `attachTileResize` drives, drawn where the tile resize controller gives it attributes, with
   * the controller's session (each resize one `workspace.card.setTile`). Focusable with
   * Shift+arrow steps only with `tiles.resize.keys`.
   */
  import type { CardNode, TileGrid, TileSpan } from "@/core";
  import { tileResizeHandle } from "@/shell-common/classes";
  import type { SvelteShell } from "./shell";
  import { TILE_RESIZE_ATTR } from "@/shell-common/tileResize";
  import { useTileResizeHandle } from "./tiles.svelte";

  let {
    shell,
    node,
    span,
    grid,
  }: { shell: SvelteShell; node: CardNode; span: TileSpan; grid?: TileGrid | undefined } =
    $props();
  let el: HTMLElement | undefined = $state();
  const handle = useTileResizeHandle(
    shell,
    () => el,
    () => node.id,
    () => span,
    () => grid,
  );
  const attrs = $derived.by(() => {
    const given = handle.current;
    if (!given) return null;
    const { tabindex, ...rest } = given;
    return { ...rest, [TILE_RESIZE_ATTR]: "", tabindex: Number(tabindex) };
  });
</script>

{#if attrs}
  <span bind:this={el} {...attrs} data-no-drag="" class={tileResizeHandle}></span>
{/if}
