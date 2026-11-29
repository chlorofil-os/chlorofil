import { type KeyboardEvent, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { selectReadOnly, type WorkspaceState } from "@/core";
import { useCommandRegistry, useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { SummaryBadge } from "@/components/ui";
import { useContextMenuTriggers } from "@/components/useLongPress";
import {
  fieldCheckbox,
  fieldInput,
  fieldSelect,
  focusRing,
  layoutRowTitle,
  layoutTable,
  layoutTableRow,
  layoutTd,
  layoutTh,
} from "@/shell-common/classes";
import {
  type CellEditor,
  cellCall,
  cellEditor,
  editorValue,
  type LayoutItem,
  layoutValue,
  runLayoutCall,
  sortItems,
  type TableColumn,
  textOf,
  valueText,
} from "@/shell-common/layouts";
import { binFactText } from "@/shell-common/binFacts";
import { fill } from "@/shell-common/strings";
import { cn } from "@/lib/cn";
import type { LayoutSelection } from "./selection";

/**
 * The `table` layout (spec 03-views §3.1, §3.2): a header button per column sorts by it (ascending,
 * then descending, then the source's order); a row per item, the title cell its Open button; a
 * cell with an editor (a column's `edit` action, or a runtime field) edits inline and commits on
 * change (select, checkbox) or Enter / blur, one registry call; a refusal posts a notice. A bin's
 * fact columns (decision 198) are read-only text. Rows
 * are multi-selectable (spec 03-views §3.3) and carry the card menu.
 */
export function LayoutTable({
  state,
  items,
  columns,
  actions,
  selection,
  label,
}: {
  state: WorkspaceState;
  items: readonly LayoutItem[];
  columns: readonly TableColumn[];
  actions: CardActions;
  selection: LayoutSelection;
  label: string;
}) {
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const sortColumn = sort ? columns.find((c) => c.key === sort.key) : undefined;
  const rows = sort && sortColumn ? sortItems(state, items, sortColumn, sort.dir) : items;
  const cycle = (key: string) =>
    setSort((current) =>
      current?.key !== key
        ? { key, dir: "asc" }
        : current.dir === "asc"
          ? { key, dir: "desc" }
          : null,
    );
  return (
    <table
      role="grid"
      aria-multiselectable="true"
      aria-label={label}
      data-layout-table=""
      className={layoutTable}
    >
      <thead>
        <tr>
          {columns.map((c) => {
            const dir = sort?.key === c.key ? sort.dir : undefined;
            return (
              <th
                key={c.key}
                scope="col"
                aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}
                className={layoutTh}
              >
                <button
                  type="button"
                  data-column={c.key}
                  onClick={() => cycle(c.key)}
                  className={cn("inline-flex items-center gap-1 rounded-sm", focusRing)}
                >
                  {c.label}
                  {dir === "asc" ? <ArrowUp size={12} aria-hidden="true" /> : null}
                  {dir === "desc" ? <ArrowDown size={12} aria-hidden="true" /> : null}
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((item) => (
          <TableRow
            key={item.id}
            state={state}
            item={item}
            columns={columns}
            actions={actions}
            selection={selection}
          />
        ))}
      </tbody>
    </table>
  );
}

function TableRow({
  state,
  item,
  columns,
  actions,
  selection,
}: {
  state: WorkspaceState;
  item: LayoutItem;
  columns: readonly TableColumn[];
  actions: CardActions;
  selection: LayoutSelection;
}) {
  const registry = useCommandRegistry();
  const readOnly = useWorkspace((s) => selectReadOnly(s, item.id));
  const selected = selection.selected.includes(item.id);
  const menu = useContextMenuTriggers((opener, at) =>
    actions.openMenu({ cardId: item.id, opener, trigger: "context", ...(at ? { at } : {}) }),
  );
  const open = () => actions.focus(item.id);
  return (
    <tr
      aria-selected={selected}
      data-layout-item={item.id}
      data-chlorofil-card={item.id}
      tabIndex={selection.active === item.id ? 0 : -1}
      className={layoutTableRow(selected)}
      {...menu}
      onFocus={(e) => {
        if (e.target === e.currentTarget) selection.setActive(item.id);
      }}
      onKeyDown={(e) => {
        menu.onKeyDown(e);
        if (e.defaultPrevented) return;
        if (selection.onItemKey(e, item.id, open)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {columns.map((c) => {
        if (c.bin) {
          return (
            <td key={c.key} data-cell={c.key} data-bin-fact={c.bin} className={layoutTd}>
              <span className="text-sm">{item.bin ? binFactText(item.bin.item, c.bin) : ""}</span>
            </td>
          );
        }
        const { ref } = c.column;
        const value = layoutValue(state, item, ref);
        const title = "meta" in ref && ref.meta === "title";
        const editor = title ? undefined : cellEditor(registry, state, item, c.column, readOnly);
        return (
          <td key={c.key} data-cell={c.key} className={layoutTd}>
            {title ? (
              <span className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  tabIndex={-1}
                  className={layoutRowTitle}
                  onClick={(e) => {
                    e.stopPropagation();
                    open();
                  }}
                >
                  {item.read.meta.title}
                </button>
                <SummaryBadge summary={item.read.summary} />
              </span>
            ) : editor ? (
              <CellInput
                editor={editor}
                value={value}
                label={fill(actions.config.strings.layoutEditCell, {
                  column: c.label,
                  title: item.read.meta.title,
                })}
                onCommit={(next) =>
                  void runLayoutCall(registry, actions.config.strings, cellCall(editor, item, next))
                }
              />
            ) : (
              <span className="text-sm">{valueText(state, value)}</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

/** A cell's inline editor: commits only a value that differs from the cell's. */
function CellInput({
  editor,
  value,
  label,
  onCommit,
}: {
  editor: CellEditor;
  value: unknown;
  label: string;
  onCommit: (value: ReturnType<typeof editorValue>) => void;
}) {
  const shown = textOf(value);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (raw: string | boolean) => {
    setDraft(null);
    const next = editorValue(editor, raw);
    if (textOf(next) === shown) return;
    onCommit(next);
  };
  const stop = (e: KeyboardEvent<HTMLElement>) => {
    e.stopPropagation();
    if (e.key === "Enter" && e.currentTarget instanceof HTMLInputElement) {
      commit(e.currentTarget.value);
    }
    if (e.key === "Escape") setDraft(null);
  };
  if (editor.kind === "boolean") {
    return (
      <input
        type="checkbox"
        aria-label={label}
        className={fieldCheckbox}
        checked={value === true}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => commit(e.currentTarget.checked)}
      />
    );
  }
  if (editor.kind === "select") {
    return (
      <select
        aria-label={label}
        className={cn(fieldSelect, "w-36")}
        value={shown}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onChange={(e) => commit(e.currentTarget.value)}
      >
        {shown === "" ? <option value="">—</option> : null}
        {(editor.options ?? []).map((option) => (
          <option key={textOf(option)} value={textOf(option)}>
            {textOf(option)}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      type={editor.kind === "number" ? "number" : "text"}
      aria-label={label}
      className={cn(fieldInput, "w-36")}
      value={draft ?? shown}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={(e) => {
        if (draft !== null) commit(e.currentTarget.value);
      }}
      onKeyDown={stop}
    />
  );
}
