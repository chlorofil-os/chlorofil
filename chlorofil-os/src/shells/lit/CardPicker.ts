/**
 * The card picker (spec 05-shell §4.5, §4.9, 04-facts-query §6), `<chlorofil-lit-card-picker>`, as
 * the Solid shell's `CardPicker` and picker.ts, what the dialog queue's `picker` slot opens (Move
 * to…, Copy to…, Link to existing card…): every card as an indented tree, each disabled with its
 * reason where the card cannot go. The Move / Copy toggle (a radio group, arrow keys switch; none
 * in link mode) picks the call. A filter field (APG combobox) narrows the list to titles containing
 * its text, shown flat with their location; Up/Down, Home/End move over enabled rows only, Enter
 * chooses. The lit row is the hovered one, else the active one; a lit disabled row shows its reason
 * inline, and choosing it puts the reason in the live line. Choosing is the mode's registry call
 * with caller `ui`; a refusal goes to the live line, success closes. The rules are
 * shell-common/picker.ts's.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { type CardId, type CardNode, selectLocation } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { typeIconRef } from "@/shell-common/icons";
import {
  filterPickerRows,
  nextEnabled,
  PICKER_MODES,
  pickerCall,
  pickerKeyTarget,
  pickerLit,
  type PickerMode,
  pickerReasons,
  type PickerRow,
  pickerRows,
  pickerTitle,
} from "@/shell-common/picker";
import { resultText } from "@/shell-common/strings";
import type { PickerRequest } from "@/shell-common/tools/ui";
import { iconSpan } from "./controls";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { flushShell, ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

export class LitCardPicker extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    request: { attribute: false },
    mode: { state: true },
    query: { state: true },
    error: { state: true },
    hovered: { state: true },
    picked: { state: true },
  };

  declare shell: LitShell;
  declare request: PickerRequest;
  onClose: (() => void) | undefined;
  declare mode: PickerMode;
  declare query: string;
  declare error: string;
  declare hovered: number | null;
  declare picked: CardId | null;
  private tree: WorkspaceController<CardNode> | undefined;
  private started = false;
  private readonly ids = { title: uniqueId(), list: uniqueId(), option: uniqueId() };

  constructor() {
    super();
    this.mode = "move";
    this.query = "";
    this.error = "";
    this.hovered = null;
    this.picked = null;
  }

  override connectedCallback(): void {
    if (!this.started) {
      this.started = true;
      this.mode = this.request.mode;
      this.tree = new WorkspaceController(this, this.shell.context.store, (state) => state.tree);
    }
    super.connectedCallback();
  }

  private rowId(i: number): string {
    return `${this.ids.option}-${String(i)}`;
  }

  /** The filtered rows, their refusals and the active row. */
  private model(tree: CardNode): {
    rows: readonly PickerRow[];
    reasons: readonly (string | null)[];
    active: number;
  } {
    const { registry, config } = this.shell.context;
    const rows = filterPickerRows(pickerRows(tree), this.query.trim().toLowerCase());
    const reasons = pickerReasons(registry, config.strings, tree, this.request, this.mode, rows);
    const at = rows.findIndex((r) => r.node.id === this.picked);
    const active = at >= 0 && reasons[at] === null ? at : nextEnabled(reasons, 0, 1, 0);
    return { rows, reasons, active };
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private choose(index: number): void {
    const tree = this.tree?.value;
    if (!tree) return;
    const { rows, reasons } = this.model(tree);
    const row = rows[index];
    const reason = reasons[index];
    if (!row) return;
    if (reason) {
      this.error = reason;
      return;
    }
    const { context } = this.shell;
    const { tool, args } = pickerCall(this.request, this.mode, row.node.id);
    void callUi(context, tool, args).then((result) => {
      if (result.isError) this.error = resultText(context.config.strings, result) ?? "";
      else this.close();
    });
  }

  private setMode(next: PickerMode): void {
    this.mode = next;
    this.error = "";
  }

  private readonly onInputKey = (event: KeyboardEvent) => {
    const tree = this.tree?.value;
    if (!tree) return;
    const { rows, reasons, active } = this.model(tree);
    const target = pickerKeyTarget(reasons, active, event.key);
    if (target !== undefined) {
      event.preventDefault();
      const row = rows[target];
      if (!row) return;
      this.picked = row.node.id;
      this.hovered = null;
      this.error = "";
      void flushShell().then(() =>
        document.getElementById(this.rowId(target))?.scrollIntoView({ block: "nearest" }),
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      this.choose(active);
    }
  };

  private readonly onModeKey = (event: KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const next = this.mode === "move" ? "copy" : "move";
    this.setMode(next);
    void flushShell().then(() =>
      this.querySelector<HTMLElement>(`[data-picker-mode="${next}"]`)?.focus(),
    );
  };

  private hover(
    index: number | null,
    rows: readonly PickerRow[],
    reasons: readonly (string | null)[],
  ): void {
    if (index === null || this.hovered === index) {
      this.hovered = index;
      return;
    }
    this.hovered = index;
    const row = rows[index];
    if (row && reasons[index] === null) this.picked = row.node.id;
  }

  protected override render(): TemplateResult | typeof nothing {
    const tree = this.tree?.value;
    if (!tree) return nothing;
    const shell = this.shell;
    const { strings } = shell.context.config;
    const { rows, reasons, active } = this.model(tree);
    const needle = this.query.trim().toLowerCase();
    const lit = pickerLit(active, this.hovered);
    const modes =
      this.request.mode === "link"
        ? nothing
        : html`<div
            role="radiogroup"
            aria-label=${strings.pickerMode}
            class="inline-flex shrink-0 self-start rounded-sm border border-border p-0.5"
          >
            ${PICKER_MODES.map(
              (value) =>
                html`<button
                  type="button"
                  role="radio"
                  data-picker-mode=${value}
                  aria-checked=${this.mode === value ? "true" : "false"}
                  tabindex=${this.mode === value ? 0 : -1}
                  class=${cn(
                    "rounded-sm px-3 py-1 text-sm font-medium transition-colors",
                    focusRing,
                    this.mode === value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  @click=${() => {
                    this.setMode(value);
                  }}
                  @keydown=${this.onModeKey}
                >
                  ${value === "move" ? strings.pickerMove : strings.pickerCopy}
                </button>`,
            )}
          </div>`;
    const content = html`<div class="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <h2 id=${this.ids.title} class="shrink-0 truncate text-lg font-semibold text-foreground">
        ${pickerTitle(strings, tree, this.request, this.mode)}
      </h2>
      ${modes}
      <input
        type="text"
        role="combobox"
        data-picker-filter=""
        aria-label=${strings.pickerFilter}
        aria-expanded="true"
        aria-controls=${this.ids.list}
        aria-autocomplete="list"
        aria-activedescendant=${rows[active] ? this.rowId(active) : nothing}
        placeholder=${strings.pickerFilter}
        spellcheck="false"
        .value=${live(this.query)}
        class=${cn(fieldInput, "w-full shrink-0")}
        @input=${(event: Event) => {
          this.query = inputValue(event);
          this.picked = null;
          this.error = "";
        }}
        @keydown=${this.onInputKey}
      />
      <div
        id=${this.ids.list}
        role="listbox"
        aria-label=${strings.pickerList}
        class=${cn(
          "min-h-0 flex-1 overflow-y-auto rounded-sm border border-border py-1",
          scrollArea,
        )}
        @mouseleave=${() => {
          this.hover(null, rows, reasons);
        }}
      >
        ${repeat(
          rows,
          (row) => row.node.id,
          ({ node, depth }, i) => {
            const reason = reasons[i] ?? null;
            const location = selectLocation(tree, node.id);
            const label = location
              ? `${node.title} ${strings.pickerRowIn} ${location}`
              : node.title;
            return html`<div
              id=${this.rowId(i)}
              role="option"
              aria-selected=${i === active ? "true" : "false"}
              aria-disabled=${reason !== null ? "true" : nothing}
              aria-label=${label}
              aria-description=${reason ?? nothing}
              title=${reason ?? nothing}
              data-picker-id=${node.id}
              style=${`padding-left: ${String(12 + (needle ? 0 : depth * 16))}px`}
              class=${cn(
                "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
                i === lit && "bg-accent",
                reason !== null ? "text-muted-foreground" : "text-foreground",
              )}
              @pointermove=${() => {
                this.hover(i, rows, reasons);
              }}
              @mousedown=${(event: Event) => {
                event.preventDefault();
              }}
              @click=${() => {
                if (reason === null) this.picked = node.id;
                this.choose(i);
              }}
            >
              ${iconSpan(
                typeIconRef(node),
                16,
                "shrink-0 text-muted-foreground",
                shell.iconResolver,
              )}
              <span class="min-w-0 truncate">${node.title}</span>
              ${needle && location
                ? html`<span class="min-w-0 shrink truncate text-xs text-muted-foreground"
                    >${location}</span
                  >`
                : nothing}
              ${reason !== null && i === lit
                ? html`<span data-picker-reason="" class="ml-auto shrink-0 text-xs italic"
                    >${reason}</span
                  >`
                : nothing}
            </div>`;
          },
        )}
      </div>
      <p aria-live="polite" class="shrink-0 text-sm text-destructive empty:hidden">${this.error}</p>
      <div class="flex shrink-0 justify-end">
        <button type="button" class=${textButton()} @click=${this.close}>${strings.cancel}</button>
      </div>
    </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.ids.title}
      .placement=${"top"}
      .initialFocus=${() => this.querySelector<HTMLElement>("[data-picker-filter]")}
      .panelClass=${"p-0"}
      .onDismiss=${this.close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}
