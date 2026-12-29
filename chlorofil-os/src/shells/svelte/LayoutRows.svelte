<script lang="ts">
  /** `list` rows and leaf rows in a multi-selectable listbox named by the layout's owner. */
  import { layoutRows } from "@/shell-common/classes";
  import type { LayoutItem } from "@/shell-common/layouts";
  import type { LayoutSelection } from "./layouts.svelte";
  import type { SvelteShell } from "./shell";
  import LayoutRow from "./LayoutRow.svelte";

  let {
    shell,
    items,
    label,
    selection,
    query = false,
  }: {
    shell: SvelteShell;
    items: readonly LayoutItem[];
    label: string;
    selection: LayoutSelection;
    query?: boolean;
  } = $props();
</script>

<div role="listbox" aria-multiselectable="true" aria-label={label} class={layoutRows}>
  {#each items as item (item.id)}
    <LayoutRow {shell} {item} {selection} {query} />
  {/each}
</div>
