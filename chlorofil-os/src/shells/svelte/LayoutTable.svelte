<script lang="ts">
  /**
   * The `table` layout (spec 03-views §3.1, §3.2), as the React shell's `LayoutTable`: a
   * multi-selectable `grid` (`data-layout-table`) named by the layout's owner; a header button per
   * column (`data-column`, `aria-sort`) cycles its sort ascending, descending, then the source's
   * order (layouts.svelte.ts `useTableSort`); a `TableRow` per item.
   */
  import type { WorkspaceState } from "@/core";
  import { cn } from "@/lib/cn";
  import { focusRing, layoutTable, layoutTh } from "@/shell-common/classes";
  import { type LayoutItem, type TableColumn, tableRows } from "@/shell-common/layouts";
  import type { LayoutSelection } from "./layouts.svelte";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";
  import TableRow from "./TableRow.svelte";

  let {
    shell,
    state,
    items,
    columns,
    selection,
    label,
  }: {
    shell: SvelteShell;
    state: WorkspaceState;
    items: readonly LayoutItem[];
    columns: readonly TableColumn[];
    selection: LayoutSelection;
    label: string;
  } = $props();
  const table = $derived(selection.table);
  const rows = $derived(tableRows(state, items, columns, table.sort));
  const dirOf = (key: string) => (table.sort?.key === key ? table.sort.dir : undefined);
  const ariaSort = (key: string) => {
    const dir = dirOf(key);
    return dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none";
  };
  const headerButton = cn("inline-flex items-center gap-1 rounded-sm", focusRing);
</script>

<table
  role="grid"
  aria-multiselectable="true"
  aria-label={label}
  data-layout-table=""
  class={layoutTable}
>
  <thead>
    <tr>
      {#each columns as c (c.key)}
        <th scope="col" aria-sort={ariaSort(c.key)} class={layoutTh}>
          <button
            type="button"
            data-column={c.key}
            class={headerButton}
            onclick={() => table.cycle(c.key)}
          >
            {c.label}
            {#if dirOf(c.key)}
              <Icon
                icon={{ name: dirOf(c.key) === "asc" ? "arrow-up" : "arrow-down" }}
                px={12}
                resolver={shell.iconResolver}
              />
            {/if}
          </button>
        </th>
      {/each}
    </tr>
  </thead>
  <tbody>
    {#each rows as item (item.id)}
      <TableRow {shell} {state} {item} {columns} {selection} />
    {/each}
  </tbody>
</table>
