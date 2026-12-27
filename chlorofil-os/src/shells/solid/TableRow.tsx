/**
 * One row of the `table` layout (spec 03-views §3.1, §3.2), as the React shell's `TableRow`: a
 * selectable row (`data-layout-item`, a shell frame `data-chlorofil-card`, the roving tab stop)
 * with a cell per column (`data-cell`): the title cell its Open button and summary badge, a cell
 * with an editor (`cellEditor`) an inline `CellInput` whose commit is one registry call (a
 * refusal posts a notice), a bin's fact columns (decision 198) and the rest read-only text. The
 * card menu opens from right-click, Shift+F10 and long-press.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Show } from "solid-js";
import { type JsonValue, selectReadOnly, type WorkspaceState } from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { binFactText } from "@/shell-common/binFacts";
import { layoutRowTitle, layoutTableRow, layoutTd } from "@/shell-common/classes";
import {
  type CellEditor,
  cellCall,
  cellEditor,
  type LayoutItem,
  layoutValue,
  runLayoutCall,
  type TableColumn,
  valueText,
} from "@/shell-common/layouts";
import { fill } from "@/shell-common/strings";
import { CellInput } from "./CellInput";
import { KeyedFor } from "./dom";
import { type LayoutSelection, rowEvents } from "./layouts";
import { toolsAccessor } from "./reactive";
import type { SolidShell } from "./shell";
import { SummaryBadge } from "./SummaryBadge";

interface Cell {
  readonly key: string;
  readonly kind: "bin" | "title" | "editor" | "text";
  readonly bin?: string | undefined;
  readonly text: string;
  readonly value?: JsonValue | undefined;
  readonly editor?: CellEditor | undefined;
  readonly label: string;
}

export function TableRow(props: {
  shell: SolidShell;
  state: WorkspaceState;
  item: LayoutItem;
  columns: readonly TableColumn[];
  selection: LayoutSelection;
}): JSX.Element {
  const { shell } = props;
  const { registry, config } = shell.context;
  const id = () => props.item.id;
  const readOnly = useWorkspace(shell.context.store, (now) => selectReadOnly(now, id()));
  const revision = toolsAccessor(registry);
  const open = () => shell.actions.focus(id());
  const events = rowEvents(shell, props.selection, id, open);
  const selected = createMemo(() => props.selection.selected.includes(id()));
  const tabbable = createMemo(() => props.selection.active === id());
  const cells = createMemo(() => {
    revision();
    return props.columns.map((c): Cell => {
      if (c.bin) {
        return {
          key: c.key,
          kind: "bin",
          bin: c.bin,
          text: props.item.bin ? binFactText(props.item.bin.item, c.bin) : "",
          label: c.label,
        };
      }
      const { ref } = c.column;
      const value = layoutValue(props.state, props.item, ref);
      if ("meta" in ref && ref.meta === "title") {
        return { key: c.key, kind: "title", text: props.item.read.meta.title, label: c.label };
      }
      const editor = cellEditor(registry, props.state, props.item, c.column, readOnly());
      return editor
        ? {
            key: c.key,
            kind: "editor",
            text: "",
            value,
            editor,
            label: fill(config.strings.layoutEditCell, {
              column: c.label,
              title: props.item.read.meta.title,
            }),
          }
        : { key: c.key, kind: "text", text: valueText(props.state, value), label: c.label };
    });
  });
  const onTitle = (event: MouseEvent) => {
    event.stopPropagation();
    open();
  };
  const commit = (editor: CellEditor, value: JsonValue | undefined) =>
    void runLayoutCall(registry, config.strings, cellCall(editor, props.item, value));
  return (
    <tr
      aria-selected={selected() ? "true" : "false"}
      data-layout-item={props.item.id}
      data-chlorofil-card={props.item.id}
      tabindex={tabbable() ? 0 : -1}
      class={layoutTableRow(selected())}
      {...events}
    >
      <KeyedFor each={cells()} by={(cell) => cell.key}>
        {(cell) => (
          <td data-cell={cell().key} data-bin-fact={cell().bin} class={layoutTd}>
            <Show
              when={cell().kind === "title"}
              fallback={
                <Show
                  when={cell().kind === "editor" ? cell().editor : undefined}
                  fallback={<span class="text-sm">{cell().text}</span>}
                >
                  {(editor) => (
                    <CellInput
                      editor={editor()}
                      value={cell().value}
                      label={cell().label}
                      onCommit={(next) => commit(editor(), next)}
                    />
                  )}
                </Show>
              }
            >
              <span class="flex min-w-0 items-center gap-2">
                <button type="button" tabindex={-1} class={layoutRowTitle} on:click={onTitle}>
                  {cell().text}
                </button>
                <SummaryBadge summary={props.item.read.summary} />
              </span>
            </Show>
          </td>
        )}
      </KeyedFor>
    </tr>
  );
}
