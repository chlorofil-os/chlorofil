<script lang="ts">
  /**
   * The reorder line of a card drag (spec 03-views §4, decision 210), as the React shell's
   * `ReorderLine`: the one overlay that shows where a drop beside a tile lands, a manual popover
   * painted from the drag controller's `line` (shell-common `paintLine`) whenever it changes,
   * without re-rendering.
   */
  import { onDestroy, onMount } from "svelte";
  import { controllerWatch } from "@/bindings/svelte";
  import { paintLine, REORDER_LINE_ATTR, reorderLineClass } from "@/shell-common/reorderLine";
  import type { SvelteShell } from "./shell";

  let { shell }: { shell: SvelteShell } = $props();
  let el: HTMLElement | undefined = $state();
  const attrs = { popover: "manual", [REORDER_LINE_ATTR]: "" };
  onMount(() => {
    if (el) paintLine(el, shell.drag.snapshot().line);
  });
  onDestroy(() => {
    if (el) paintLine(el, null);
  });
  onDestroy(
    controllerWatch(
      shell.drag,
      (now) => now.line,
      (line) => {
        if (el) paintLine(el, line);
      },
    ),
  );
</script>

<div bind:this={el} aria-hidden="true" {...attrs} class={reorderLineClass}></div>
