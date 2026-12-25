<script lang="ts">
  /**
   * The `canvas` layout (decisions 254–256, spec 05-shell §1.7), as the React shell's
   * `CanvasLayout`: each child's thumbnail in a `data-canvas-item` frame at its cell, with a move
   * handle where it can be moved. Model and behaviour are shell-common's (`canvas.ts`).
   */
  import {
    type CardLayoutOptions,
    type CardNode,
    selectDisplayNumber,
    type WorkspaceState,
  } from "@/core";
  import { canvasFrame, canvasItem, canvasMoveHandle } from "@/shell-common/classes";
  import {
    attachCanvas,
    canvasHandleAttrs,
    canvasItemAttrs,
    canvasItemStyle,
    canvasModel,
    canvasMovable,
  } from "@/shell-common/canvas";
  import { styleText } from "./dom";
  import type { SvelteShell } from "./shell";
  import CardThumbnail from "./CardThumbnail.svelte";

  let {
    shell,
    workspace,
    nodes,
    options,
  }: {
    shell: SvelteShell;
    workspace: WorkspaceState;
    nodes: readonly CardNode[];
    options: CardLayoutOptions | undefined;
  } = $props();
  const { registry, config } = shell.context;
  const model = $derived(canvasModel(nodes, config.tiles, options));
  let el: HTMLElement | undefined = $state();
  $effect(() => (el ? attachCanvas(el, { registry, strings: config.strings }) : undefined));
</script>

<div
  bind:this={el}
  data-canvas=""
  data-tile-grid=""
  class={canvasFrame}
  style={styleText(model.style)}
>
  {#each model.tiles as { node, placement } (node.id)}
    <div
      {...canvasItemAttrs(placement)}
      class={canvasItem}
      style={styleText(canvasItemStyle(placement))}
    >
      <CardThumbnail
        {shell}
        {node}
        number={selectDisplayNumber(workspace.tree, node.id)}
        cols={placement.span.cols}
        rows={placement.span.rows}
        grid={model.grid}
      />
      {#if canvasMovable(registry, node.id)}
        <button
          {...canvasHandleAttrs(config.strings, node.title, placement)}
          class={canvasMoveHandle}
        ></button>
      {/if}
    </div>
  {/each}
</div>
