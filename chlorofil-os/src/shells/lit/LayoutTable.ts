/**
 * The `table` layout (spec 03-views §3.1, §3.2), `<chlorofil-lit-layout-table>`, as the Solid
 * shell's `LayoutTable`, `TableRow`, `CellInput` and layouts.ts `useTableSort`: a multi-selectable
 * `grid` (`data-layout-table`) named by the layout's owner; a header button per column
 * (`data-column`, `aria-sort`) cycles its sort ascending, descending, then the source's order. A
 * row per item: selectable (`data-layout-item`, a shell frame `data-chlorofil-card`, the roving tab
 * stop) with a cell per column (`data-cell`): the title cell its Open button and summary badge, a
 * cell with an editor (`cellEditor`) an inline `<chlorofil-lit-cell-input>` whose commit is one
 * registry call (a refusal posts a notice), a bin's fact columns (decision 198) and the rest
 * read-only text; the card menu opens from right-click, Shift+F10 and long-press. A cell input: a
 * checkbox or a select commits on change, a text or number input on Enter or blur (Escape drops the
 * draft); only a value that differs from the cell's is committed; keys and clicks stay in the cell.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { type CardId, type JsonValue, selectReadOnly, type WorkspaceState } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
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
  editorValue,
  type LayoutItem,
  runLayoutCall,
  type TableColumn,
  tableRows,
  type TableSort,
  textOf,
} from "@/shell-common/layouts";
import { tableCell } from "@/shell-common/tableCells";
import { iconSpan } from "./controls";
import { selectableRow } from "@/shell-common/layoutEvents";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { ShellElement } from "./element";
import type { LayoutSelection } from "./layoutState";
import { toolsListen } from "./reactive";
import type { LitShell } from "./shell";
import { summaryBadgeOf } from "./tiles";
import { cardMenuTriggers } from "./toolbar";

export class LitLayoutTable extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    items: { attribute: false },
    columns: { attribute: false },
    selection: { attribute: false },
    view: { attribute: false },
    label: { attribute: false },
    sort: { attribute: false },
  };

  declare shell: LitShell;
  declare items: readonly LayoutItem[];
  declare columns: readonly TableColumn[];
  declare selection: LayoutSelection;
  declare view: { readonly selected: readonly CardId[]; readonly active: CardId | undefined };
  declare label: string;
  declare sort: TableSort | null;
  private state: WorkspaceController<WorkspaceState> | undefined;

  override connectedCallback(): void {
    if (!this.state) {
      this.state = new WorkspaceController(this, this.shell.context.store, (now) => now);
      toolsListen(this, this.shell.context.registry);
    }
    super.connectedCallback();
  }

  private cell(state: WorkspaceState, item: LayoutItem, column: TableColumn): TemplateResult {
    const { actions, context } = this.shell;
    const cell = tableCell(context, state, item, column, selectReadOnly(state, item.id));
    const { editor } = cell;
    let body = html`<span class="text-sm">${cell.text}</span>`;
    if (cell.kind === "title") {
      body = html`<span class="flex min-w-0 items-center gap-2">
        <button
          type="button"
          tabindex="-1"
          class=${layoutRowTitle}
          @click=${(event: MouseEvent) => {
            event.stopPropagation();
            actions.focus(item.id);
          }}
        >
          ${cell.text}
        </button>
        ${summaryBadgeOf(item.read.summary)}
      </span>`;
    } else if (editor) {
      body = html`<chlorofil-lit-cell-input
        .editor=${editor}
        .value=${cell.value}
        .label=${cell.text}
        .onCommit=${(next: JsonValue | undefined) =>
          void runLayoutCall(
            context.registry,
            context.config.strings,
            cellCall(editor, item, next),
          )}
      ></chlorofil-lit-cell-input>`;
    }
    return html`<td data-cell=${cell.key} data-bin-fact=${cell.bin ?? nothing} class=${layoutTd}>
      ${body}
    </td>`;
  }

  private row(state: WorkspaceState, item: LayoutItem): TemplateResult {
    const shell = this.shell;
    const id = item.id;
    const selected = this.view.selected.includes(id);
    const handlers = selectableRow(
      this.selection.events,
      () => id,
      () => {
        shell.actions.focus(id);
      },
    );
    return html`<tr
      aria-selected=${selected ? "true" : "false"}
      data-layout-item=${id}
      data-chlorofil-card=${id}
      tabindex=${this.view.active === id ? 0 : -1}
      class=${layoutTableRow(selected)}
      ${cardMenuTriggers(shell, id)}
      @focus=${handlers.focus}
      @keydown=${handlers.keydown}
    >
      ${this.columns.map((c) => this.cell(state, item, c))}
    </tr>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    if (!state) return nothing;
    const current = this.sort;
    const rows = tableRows(state, this.items, this.columns, current);
    const dirOf = (key: string) => (current?.key === key ? current.dir : undefined);
    const headerButton = cn("inline-flex items-center gap-1 rounded-sm", focusRing);
    return html`<table
      role="grid"
      aria-multiselectable="true"
      aria-label=${this.label}
      data-layout-table=""
      class=${layoutTable}
    >
      <thead>
        <tr>
          ${this.columns.map((c) => {
            const dir = dirOf(c.key);
            return html`<th
              scope="col"
              aria-sort=${dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}
              class=${layoutTh}
            >
              <button
                type="button"
                data-column=${c.key}
                class=${headerButton}
                @click=${() => {
                  this.selection.cycleSort(c.key);
                }}
              >
                ${c.label}
                ${dir
                  ? iconSpan(
                      { name: dir === "asc" ? "arrow-up" : "arrow-down" },
                      12,
                      "",
                      this.shell.iconResolver,
                    )
                  : nothing}
              </button>
            </th>`;
          })}
        </tr>
      </thead>
      <tbody>
        ${repeat(
          rows,
          (item) => item.id,
          (item) => this.row(state, item),
        )}
      </tbody>
    </table>`;
  }
}

/** A table cell's inline editor (see the file header). */
export class LitCellInput extends ShellElement {
  static override properties: PropertyDeclarations = {
    editor: { attribute: false },
    value: { attribute: false },
    label: { attribute: false },
    draft: { state: true },
  };

  declare editor: CellEditor;
  declare value: JsonValue | undefined;
  declare label: string;
  declare draft: string | null;
  onCommit: ((value: JsonValue | undefined) => void) | undefined;

  constructor() {
    super();
    this.draft = null;
  }

  private commit(raw: string | boolean): void {
    this.draft = null;
    const next = editorValue(this.editor, raw);
    if (textOf(next) === textOf(this.value)) return;
    this.onCommit?.(next);
    this.requestUpdate();
  }

  private readonly stop = (event: Event) => {
    event.stopPropagation();
  };

  protected override render(): TemplateResult {
    const shown = textOf(this.value);
    const kind = this.editor.kind;
    if (kind === "boolean") {
      return html`<input
        type="checkbox"
        aria-label=${this.label}
        class=${fieldCheckbox}
        .checked=${live(this.value === true)}
        @click=${this.stop}
        @change=${(event: Event) => {
          this.commit(inputChecked(event));
        }}
      />`;
    }
    if (kind === "select") {
      const options = (this.editor.options ?? []).map((option) => textOf(option));
      return html`<select
        aria-label=${this.label}
        class=${cn(fieldSelect, "w-36")}
        @click=${this.stop}
        @keydown=${this.stop}
        @change=${(event: Event) => {
          this.commit(inputValue(event));
        }}
      >
        ${shown === "" ? html`<option value="" .selected=${live(true)}>—</option>` : nothing}
        ${options.map(
          (option) =>
            html`<option value=${option} .selected=${live(option === shown)}>${option}</option>`,
        )}
      </select>`;
    }
    return html`<input
      type=${kind === "number" ? "number" : "text"}
      aria-label=${this.label}
      class=${cn(fieldInput, "w-36")}
      .value=${live(this.draft ?? shown)}
      @click=${this.stop}
      @input=${(event: Event) => {
        this.draft = inputValue(event);
      }}
      @blur=${(event: FocusEvent) => {
        if (this.draft !== null) this.commit(inputValue(event));
      }}
      @keydown=${(event: KeyboardEvent) => {
        event.stopPropagation();
        if (event.key === "Enter" && event.currentTarget instanceof HTMLInputElement) {
          this.commit(event.currentTarget.value);
        }
        if (event.key === "Escape") this.draft = null;
      }}
    />`;
  }
}
