<script lang="ts">
  import type { Readable } from "svelte/store";
  import type { ThumbnailContext } from "@/core";
  import { DEMO_CLASSES } from "./counter";

  let { ctx }: { ctx: Readable<ThumbnailContext> } = $props();
</script>

<p class={DEMO_CLASSES.thumbnail}>Svelte · {$ctx.summary.text ?? ""}</p>
