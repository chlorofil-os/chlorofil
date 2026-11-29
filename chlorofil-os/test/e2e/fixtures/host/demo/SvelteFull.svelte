<script lang="ts">
  import type { Readable } from "svelte/store";
  import type { FullContext } from "@/core";
  import type { CounterData } from "./counter";
  import { DEMO_CLASSES, increment } from "./counter";

  let { ctx }: { ctx: Readable<FullContext<CounterData>> } = $props();
</script>

<div class={DEMO_CLASSES.box} data-demo="svelte">
  <p class={DEMO_CLASSES.heading}>Svelte 5 counter</p>
  <p data-demo="count">Count: {$ctx.data.count}</p>
  <p class={DEMO_CLASSES.muted} data-demo="path-length">ctx.path.length: {$ctx.path.length}</p>
  <button type="button" class={DEMO_CLASSES.button} onclick={() => $ctx.setData(increment)}>
    Increment
  </button>
</div>
