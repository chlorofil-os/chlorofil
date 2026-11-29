<script lang="ts">
  import type { Readable } from "svelte/store";
  import type { FullContext } from "@/core";

  let { ctx }: { ctx: Readable<FullContext> } = $props();

  /** Throws once the card's title says "boom": the render error of an update. */
  function checked(title: string): string {
    if (title.includes("boom")) throw new Error("svelte boom");
    return title;
  }
</script>

<p data-fxtr="svelte">Svelte view: {checked($ctx.meta.title)}</p>
