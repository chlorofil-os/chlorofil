<script lang="ts">
  import type { Readable } from "svelte/store";
  import type { FullContext } from "@chlorofil-os/core";
  import type { CounterData } from "./counter";

  let { ctx }: { ctx: Readable<FullContext<CounterData>> } = $props();
</script>

<div class="flex items-center gap-4 p-6">
  <output aria-label="Count" class="min-w-16 text-center text-4xl font-semibold tabular-nums">{$ctx.data.count}</output>
  <button
    type="button"
    class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    disabled={$ctx.readOnly}
    onclick={() => $ctx.callAction("add", { by: 1 })}
  >
    Add one
  </button>
</div>
