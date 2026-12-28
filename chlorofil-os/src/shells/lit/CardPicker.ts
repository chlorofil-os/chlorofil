/**
 * The card picker's dialog (spec 05-shell §4.5, §4.9; pickerController.ts),
 * `<chlorofil-lit-card-picker>`: a Move / Copy radio group (none in link mode), a filter field (APG
 * combobox) and the list of cards.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import {
  createPickerController,
  type PickerController,
  type PickerSnapshot,
} from "@/shell-common/pickerController";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import { PICKER_MODES } from "@/shell-common/picker";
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
  };

  declare shell: LitShell;
  declare request: PickerRequest;
  onClose: (() => void) | undefined;
  private picker: PickerController | undefined;
  private view: ControllerState<PickerSnapshot> | undefined;
  private readonly ids = { title: uniqueId(), list: uniqueId(), option: uniqueId() };

  override connectedCallback(): void {
    if (!this.picker) {
      this.picker = createPickerController(this.shell.context, this.request, this.close);
      new ControllerStart(this, this.picker);
      this.view = new ControllerState(this, this.picker);
    }
    super.connectedCallback();
  }

  private rowId(i: number): string {
    return `${this.ids.option}-${String(i)}`;
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private readonly onInputKey = (event: KeyboardEvent) => {
    const result = this.picker?.key(event.key);
    if (!result?.handled) return;
    event.preventDefault();
    const { shown } = result;
    if (shown === undefined) return;
    void flushShell().then(() =>
      document.getElementById(this.rowId(shown))?.scrollIntoView({ block: "nearest" }),
    );
  };

  private readonly onModeKey = (event: KeyboardEvent) => {
    const next = this.picker?.modeKey(event.key);
    if (!next) return;
    event.preventDefault();
    void flushShell().then(() =>
      this.querySelector<HTMLElement>(`[data-picker-mode="${next}"]`)?.focus(),
    );
  };

  protected override render(): TemplateResult | typeof nothing {
    const { picker, shell } = this;
    const view = this.view?.value;
    if (!picker || !view) return nothing;
    const { strings } = shell.context.config;
    const { mode, rows, active, lit } = view;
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
                  aria-checked=${mode === value ? "true" : "false"}
                  tabindex=${mode === value ? 0 : -1}
                  class=${cn(
                    "rounded-sm px-3 py-1 text-sm font-medium transition-colors",
                    focusRing,
                    mode === value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  @click=${() => {
                    picker.setMode(value);
                  }}
                  @keydown=${this.onModeKey}
                >
                  ${value === "move" ? strings.pickerMove : strings.pickerCopy}
                </button>`,
            )}
          </div>`;
    const content = html`<div class="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <h2 id=${this.ids.title} class="shrink-0 truncate text-lg font-semibold text-foreground">
        ${view.title}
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
        .value=${live(view.query)}
        class=${cn(fieldInput, "w-full shrink-0")}
        @input=${(event: Event) => {
          picker.setQuery(inputValue(event));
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
          picker.hover(null);
        }}
      >
        ${repeat(
          rows,
          (row) => row.id,
          ({ id, title, icon, label, location, indent, reason }, i) =>
            html`<div
              id=${this.rowId(i)}
              role="option"
              aria-selected=${i === active ? "true" : "false"}
              aria-disabled=${reason !== null ? "true" : nothing}
              aria-label=${label}
              aria-description=${reason ?? nothing}
              title=${reason ?? nothing}
              data-picker-id=${id}
              style=${`padding-left: ${String(indent)}px`}
              class=${cn(
                "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
                i === lit && "bg-accent",
                reason !== null ? "text-muted-foreground" : "text-foreground",
              )}
              @pointermove=${() => {
                picker.hover(i);
              }}
              @mousedown=${(event: Event) => {
                event.preventDefault();
              }}
              @click=${() => {
                picker.click(i);
              }}
            >
              ${iconSpan(icon, 16, "shrink-0 text-muted-foreground", shell.iconResolver)}
              <span class="min-w-0 truncate">${title}</span>
              ${location
                ? html`<span class="min-w-0 shrink truncate text-xs text-muted-foreground"
                    >${location}</span
                  >`
                : nothing}
              ${reason !== null && i === lit
                ? html`<span data-picker-reason="" class="ml-auto shrink-0 text-xs italic"
                    >${reason}</span
                  >`
                : nothing}
            </div>`,
        )}
      </div>
      <p aria-live="polite" class="shrink-0 text-sm text-destructive empty:hidden">${view.error}</p>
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
