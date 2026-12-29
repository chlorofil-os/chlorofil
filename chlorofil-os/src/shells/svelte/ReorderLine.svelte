<script lang="ts">
  /**
   * The overlay that shows where a drop beside a tile lands (reorderLine.ts), painted from the drag
   * controller's `line` whenever it changes, without re-rendering.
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
