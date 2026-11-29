<script lang="ts">
  /**
   * `list` rows and leaf rows (spec 03-views §3.1, decision 156), as the React shell's
   * `LayoutRows`: one `LayoutRow` per item in a multi-selectable listbox named by the layout's
   * owner (spec 03-views §3.3).
   */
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
