/** The cells of the `table` layout's rows (spec 03-views §3.2). */
import type { CommandRegistry, JsonValue, WorkspaceState } from "@/core";
import { binFactText } from "./binFacts";
import {
  type CellEditor,
  cellEditor,
  type LayoutItem,
  layoutValue,
  type TableColumn,
  valueText,
} from "./layouts";
import { fill, type ShellStrings } from "./strings";

/** One cell as a shell draws it. */
export interface TableCell {
  readonly key: string;
  /** `title`: the row's Open button and summary badge; `editor`: an inline input. */
  readonly kind: "title" | "editor" | "text";
  /** The text shown; an editor's accessible name. */
  readonly text: string;
  /** A bin's fact column (decision 198). */
  readonly bin?: TableColumn["bin"];
  readonly value?: JsonValue | undefined;
  readonly editor?: CellEditor;
}

/** The cell of `item` in column `column`; `readOnly`: the card has no editors. */
export function tableCell(
  shell: {
    readonly registry: CommandRegistry;
    readonly config: { readonly strings: ShellStrings };
  },
  state: WorkspaceState,
  item: LayoutItem,
  { key, label, bin, column }: TableColumn,
  readOnly: boolean,
): TableCell {
  if (bin) return { key, kind: "text", bin, text: item.bin ? binFactText(item.bin.item, bin) : "" };
  const { title } = item.read.meta;
  if ("meta" in column.ref && column.ref.meta === "title")
    return { key, kind: "title", text: title };
  const value = layoutValue(state, item, column.ref);
  const editor = cellEditor(shell.registry, state, item, column, readOnly);
  if (!editor) return { key, kind: "text", text: valueText(state, value) };
  const text = fill(shell.config.strings.layoutEditCell, { column: label, title });
  return { key, kind: "editor", text, value, editor };
}
