/**
 * The `table` layout (spec 03-views §3.1, §3.2), as the React shell's `LayoutTable`: a
 * multi-selectable `grid` (`data-layout-table`) named by the layout's owner; a header button per
 * column (`data-column`, `aria-sort`) cycles its sort ascending, descending, then the source's
 * order (layouts.ts `useTableSort`); a `TableRow` per item.
 *
 * @jsxImportSource solid-js
 */
import { For, type JSX, Show } from "solid-js";
import type { WorkspaceState } from "@/core";
import { cn } from "@/lib/cn";
import { focusRing, layoutTable, layoutTh } from "@/shell-common/classes";
import type { LayoutItem, TableColumn } from "@/shell-common/layouts";
import { KeyedFor } from "./dom";
import { Icon } from "./Icon";
import { type LayoutSelection, useTableSort } from "./layouts";
import type { SolidShell } from "./shell";
import { TableRow } from "./TableRow";

export function LayoutTable(props: {
  shell: SolidShell;
  state: WorkspaceState;
  items: readonly LayoutItem[];
  columns: readonly TableColumn[];
  selection: LayoutSelection;
  label: string;
}): JSX.Element {
  const table = useTableSort(
    () => props.state,
    () => props.items,
    () => props.columns,
  );
  const dirOf = (key: string) => (table.sort?.key === key ? table.sort.dir : undefined);
  const ariaSort = (key: string) => {
    const dir = dirOf(key);
    return dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none";
  };
  const headerButton = cn("inline-flex items-center gap-1 rounded-sm", focusRing);
  return (
    <table
      role="grid"
      aria-multiselectable="true"
      aria-label={props.label}
      data-layout-table=""
      class={layoutTable}
    >
      <thead>
        <tr>
          <For each={props.columns}>
            {(c) => (
              <th scope="col" aria-sort={ariaSort(c.key)} class={layoutTh}>
                <button
                  type="button"
                  data-column={c.key}
                  class={headerButton}
                  on:click={() => table.cycle(c.key)}
                >
                  {c.label}
                  <Show when={dirOf(c.key)}>
                    <Icon
                      icon={{ name: dirOf(c.key) === "asc" ? "arrow-up" : "arrow-down" }}
                      px={12}
                      resolver={props.shell.iconResolver}
                    />
                  </Show>
                </button>
              </th>
            )}
          </For>
        </tr>
      </thead>
      <tbody>
        <KeyedFor each={table.rows} by={(item) => item.id}>
          {(item) => (
            <TableRow
              shell={props.shell}
              state={props.state}
              item={item()}
              columns={props.columns}
              selection={props.selection}
            />
          )}
        </KeyedFor>
      </tbody>
    </table>
  );
}
