<script lang="ts">
  /**
   * One row of the `table` layout (spec 03-views §3.1, §3.2), as the React shell's `TableRow`: a
   * selectable row (`data-layout-item`, a shell frame `data-chlorofil-card`, the roving tab stop)
   * with a cell per column (`data-cell`): the title cell its Open button and summary badge, a cell
   * with an editor (`cellEditor`) an inline `CellInput` whose commit is one registry call (a
   * refusal posts a notice), a bin's fact columns (decision 198) and the rest read-only text. The
   * card menu opens from right-click, Shift+F10 and long-press.
   */
  import { type JsonValue, selectReadOnly, type WorkspaceState } from "@/core";
  import { layoutRowTitle, layoutTableRow, layoutTd } from "@/shell-common/classes";
  import {
    type CellEditor,
    cellCall,
    type LayoutItem,
    runLayoutCall,
    type TableColumn,
  } from "@/shell-common/layouts";
  import { tableCell } from "@/shell-common/tableCells";
  import { type LayoutSelection, rowEvents } from "./layouts.svelte";
  import { toolsCurrent, workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import CellInput from "./CellInput.svelte";
  import SummaryBadge from "./SummaryBadge.svelte";

  let {
    shell,
    state,
    item,
    columns,
    selection,
  }: {
    shell: SvelteShell;
    state: WorkspaceState;
    item: LayoutItem;
    columns: readonly TableColumn[];
    selection: LayoutSelection;
  } = $props();
  const { registry, config } = shell.context;
  const id = item.id;
  const readOnly = workspaceCurrent(shell.context.store, (now) => selectReadOnly(now, id));
  const revision = toolsCurrent(registry);
  const open = () => shell.actions.focus(item.id);
  const events = rowEvents(shell, selection, () => item.id, open);
  const selected = $derived(selection.selected.includes(item.id));
  const tabbable = $derived(selection.active === item.id);
  const cells = $derived.by(() => {
    void revision.current;
    return columns.map((c) => tableCell(shell.context, state, item, c, readOnly.current));
  });
  const onTitle = (event: MouseEvent) => {
    event.stopPropagation();
    open();
  };
  const commit = (editor: CellEditor, value: JsonValue | undefined) =>
    void runLayoutCall(registry, config.strings, cellCall(editor, item, value));
</script>

<tr
  aria-selected={selected ? "true" : "false"}
  data-layout-item={item.id}
  data-chlorofil-card={item.id}
  tabindex={tabbable ? 0 : -1}
  class={layoutTableRow(selected)}
  {...events}
>
  {#each cells as cell (cell.key)}
    <td data-cell={cell.key} data-bin-fact={cell.bin} class={layoutTd}>
      {#if cell.kind === "title"}
        <span class="flex min-w-0 items-center gap-2">
          <button type="button" tabindex="-1" class={layoutRowTitle} onclick={onTitle}>
            {cell.text}
          </button>
          <SummaryBadge summary={item.read.summary} />
        </span>
      {:else if cell.editor}
        <CellInput
          editor={cell.editor}
          value={cell.value}
          label={cell.text}
          oncommit={(next) => cell.editor && commit(cell.editor, next)}
        />
      {:else}
        <span class="text-sm">{cell.text}</span>
      {/if}
    </td>
  {/each}
</tr>
