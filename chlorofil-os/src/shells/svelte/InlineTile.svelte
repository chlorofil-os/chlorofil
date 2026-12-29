<script lang="ts">
  /**
   * What `ctx.renderTile` renders for a reference token (spec 03-views §1.6): a button with the
   * target's icon and live title that focuses it; a target in a bin, gone or without a grant shows
   * that state instead, not a button.
   */
  import { inlineTile, inlineTileState } from "@/shell-common/classes";
  import { useInlineTile } from "./inlineTile.svelte";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";

  let { shell, id }: { shell: SvelteShell; id: string } = $props();
  const tile = useInlineTile(shell, () => id);
</script>

{#if tile.icon}
  <button
    type="button"
    data-chlorofil-card={id}
    data-inline-tile={id}
    data-ref-state="ok"
    class={inlineTile}
    onclick={tile.open}
  >
    <Icon
      icon={tile.icon}
      px={12}
      iconClass="shrink-0 text-muted-foreground"
      resolver={shell.iconResolver}
    />
    <span class="min-w-0 truncate">{tile.text}</span>
  </button>
{:else}
  <span data-inline-tile={id} data-ref-state={tile.state} class={inlineTileState}>{tile.text}</span>
{/if}
