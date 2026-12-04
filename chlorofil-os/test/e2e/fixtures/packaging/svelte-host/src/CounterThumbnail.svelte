<script lang="ts">
  import type { Readable } from "svelte/store";
  import type { ThumbnailContext } from "@chlorofil-os/core";

  let { ctx }: { ctx: Readable<ThumbnailContext> } = $props();
</script>

<p class="text-3xl font-semibold tabular-nums">{$ctx.summary.text}</p>
