/**
 * The quick switcher and command palette (spec 05-shell §2.7, §7; 10-shell-conformance §3.5
 * "switcher"), `<chlorofil-lit-switcher>`, as the Solid shell's `QuickSwitcher`, `SwitcherOption`
 * and `CommandForm`: while the switcher controller is open, a top-anchored modal "Jump to card"
 * (`<chlorofil-lit-modal>`, built anew per opening: keyed by the controller's session) with a
 * `combobox` input (`aria-activedescendant`, `aria-autocomplete="list"`) over a `listbox` of the
 * controller's groups of options, or the argument form of a chosen command; its "N results" in a
 * polite live region. A row is a card (its type icon, the match in `font-semibold`, "Current", its
 * summary badge and the parent path truncated from the start) or a command with its target, a
 * `role="option"` named as shell-common/switcherView.ts `optionView` gives; the pointer moving
 * over it makes it active, a click chooses it. The form holds the command's remaining required
 * arguments from its schema subset (text or number inputs, a checkbox, a select for an enum);
 * Enter or Run runs it (the first field with a message takes focus), a tool error stays on it as
 * an alert, Back returns to the list. Escape or a press on the backdrop closes it, and focus
 * returns where it was (the stage heading when that is gone). The state, keys and choices are the
 * controller's.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { live } from "lit/directives/live.js";
import { ref } from "lit/directives/ref.js";
import { repeat } from "lit/directives/repeat.js";
import type { CardNode } from "@/core";
import { ControllerState, ControllerWatch, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import {
  buttonBase,
  buttonVariant,
  fieldCheckbox,
  fieldInput,
  fieldSelect,
  menuGroupLabel,
  scrollArea,
  summaryBadge,
  summaryBadgeTone,
} from "@/shell-common/classes";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { jumpLabel, type ShellStrings } from "@/shell-common/strings";
import type { FormState } from "@/shell-common/switcher";
import type { SwitcherSnapshot } from "@/shell-common/switcherController";
import {
  type Marked,
  type NumberedGroup,
  numberedGroups,
  optionView,
  SWITCHER_LIST_ID as listId,
  switcherOptionId as optionId,
} from "@/shell-common/switcherView";
import type { Option } from "@/shell-common/switcher";
import { iconSpan } from "./controls";
import { ShellElement, text as textContent } from "./element";
import type { LitModalDialog } from "./ModalDialog";
import type { LitShell } from "./shell";

const FORM_ID = "chlorofil-switcher-form";
const BUTTON = cn(buttonBase, buttonVariant.secondary);
const PRIMARY = cn(buttonBase, buttonVariant.primary);

const valueOf = (event: Event) =>
  event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
    ? event.target.value
    : "";
const checkedOf = (event: Event) =>
  event.target instanceof HTMLInputElement ? event.target.checked : false;
const text = (raw: string | boolean | undefined) => (typeof raw === "string" ? raw : "");

/** A marked text: before, the match in `font-semibold`, after. */
function markedText(marked: Marked): TemplateResult {
  return html`${marked[0]}${marked[1]
    ? html`<span class="font-semibold">${marked[1]}</span>`
    : nothing}${marked[2]}`;
}

export class LitQuickSwitcher extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
  };

  declare shell: LitShell;
  private snapshot: ControllerState<SwitcherSnapshot> | undefined;
  private tree: WorkspaceController<CardNode> | undefined;
  private input: HTMLInputElement | undefined;
  private shownActive = -1;
  private formFocused: FormState["command"] | null = null;

  override connectedCallback(): void {
    if (!this.snapshot) {
      const { switcher, context } = this.shell;
      this.snapshot = new ControllerState(this, switcher);
      this.tree = new WorkspaceController(this, context.store, (state) => state.tree);
      new ControllerWatch(
        this,
        switcher,
        (now) => (now.open ? now.session : -1),
        (_next, previous) => {
          if (previous < 0) return;
          const modal = this.querySelector<LitModalDialog>("chlorofil-lit-modal");
          const play = modal?.leave();
          if (play) void this.updateComplete.then(play);
        },
      );
    }
    super.connectedCallback();
  }

  protected override updated(): void {
    const snap = this.snapshot?.value;
    if (!snap) return;
    if (snap.activeIndex !== this.shownActive) {
      this.shownActive = snap.activeIndex;
      if (snap.activeIndex >= 0) {
        document.getElementById(optionId(snap.activeIndex))?.scrollIntoView({ block: "nearest" });
      }
    }
    const command = snap.open ? (snap.form?.command ?? null) : null;
    if (command !== this.formFocused) {
      this.formFocused = command;
      if (command) {
        void this.updateComplete.then(() => {
          this.querySelector<HTMLElement>(`#${FORM_ID} input, #${FORM_ID} select`)?.focus();
        });
      }
    }
  }

  private readonly setInput = (el: Element | undefined) => {
    this.input = el instanceof HTMLInputElement ? el : undefined;
  };

  private readonly dismiss = () => {
    this.shell.switcher.close();
    requestAnimationFrame(() => {
      if (nothingFocused()) focusStageHeading();
    });
  };

  private readonly onInput = (event: Event) => {
    if (event.target instanceof HTMLInputElement) this.shell.switcher.setQuery(event.target.value);
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (this.shell.switcher.key(event.key)) event.preventDefault();
  };

  private readonly back = () => {
    this.shell.switcher.back();
    void this.updateComplete.then(() => this.input?.focus());
  };

  private option(option: Option, index: number, active: boolean, tree: CardNode): TemplateResult {
    const shell = this.shell;
    const { switcher } = shell;
    const { strings } = shell.context.config;
    const view = optionView(option, tree, strings);
    const muted = active ? "text-accent-foreground" : "text-muted-foreground";
    const body =
      view.kind === "command"
        ? html`${iconSpan(
              { name: "square-terminal" },
              16,
              "mt-0.5 shrink-0 text-muted-foreground",
              shell.iconResolver,
            )}
            <div class="min-w-0 flex-1 truncate text-sm text-foreground">
              ${markedText(view.title)}${view.target
                ? html`<span class=${muted}> · ${view.target}</span>`
                : nothing}
            </div>`
        : html`${iconSpan(
              view.icon,
              16,
              "mt-0.5 shrink-0 text-muted-foreground",
              shell.iconResolver,
            )}
            <div class="min-w-0 flex-1">
              <div class="flex min-w-0 items-center gap-2">
                <span class="min-w-0 truncate text-sm text-foreground"
                  >${markedText(view.title)}</span
                >
                ${view.current
                  ? html`<span
                      class="shrink-0 rounded-sm bg-primary px-1.5 text-[11px] font-medium text-primary-foreground"
                      >${strings.switcherCurrent}</span
                    >`
                  : nothing}
                ${view.badge
                  ? html`<span
                      data-summary-badge=""
                      title=${view.badge.text}
                      class=${cn(summaryBadge, summaryBadgeTone[view.badge.tone], "ml-auto")}
                      >${view.badge.text}</span
                    >`
                  : nothing}
              </div>
              ${view.snippet
                ? html`<div class=${cn("truncate text-xs", muted)}>
                    ${markedText(view.snippet)}
                  </div>`
                : nothing}
              ${view.location
                ? html`<div class=${cn("truncate text-left text-xs [direction:rtl]", muted)}>
                    <span dir="ltr" class="[unicode-bidi:isolate]">${view.location}</span>
                  </div>`
                : nothing}
            </div>`;
    return html`<div
      id=${optionId(index)}
      role="option"
      aria-selected=${active ? "true" : "false"}
      aria-label=${view.label}
      class=${cn(
        "flex cursor-pointer items-start gap-2.5 rounded-sm px-3 py-2",
        active && "bg-accent text-accent-foreground",
      )}
      @pointermove=${() => {
        switcher.setActive(index);
      }}
      @click=${() => {
        switcher.choose(option);
      }}
    >
      ${keyed(view.kind, body)}
    </div>`;
  }

  private options(group: NumberedGroup, active: number, tree: CardNode): unknown {
    return repeat(
      group.options,
      (row) => row.option.key,
      (row) => this.option(row.option, row.index, row.index === active, tree),
    );
  }

  private list(snap: SwitcherSnapshot, tree: CardNode, strings: ShellStrings): TemplateResult {
    const label = jumpLabel(strings);
    const groups = numberedGroups(snap.groups);
    return html`<div class="shrink-0 border-b border-border p-3">
        <input
          ${ref(this.setInput)}
          role="combobox"
          aria-expanded=${snap.options.length > 0 ? "true" : "false"}
          aria-controls=${listId}
          aria-autocomplete="list"
          aria-activedescendant=${snap.activeIndex < 0 ? nothing : optionId(snap.activeIndex)}
          aria-label=${label}
          placeholder=${strings.jumpPlaceholder}
          spellcheck="false"
          .value=${live(snap.query)}
          class="w-full bg-transparent px-1 py-1 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
          @input=${this.onInput}
          @keydown=${this.onKeyDown}
        />
      </div>
      <div
        id=${listId}
        role="listbox"
        aria-label=${strings.cardsSection}
        class=${cn("min-h-0 flex-1 overflow-y-auto p-1", scrollArea)}
      >
        ${repeat(
          groups,
          (group) => group.label || "results",
          (group) =>
            group.label
              ? html`<div role="group" aria-label=${group.label}>
                  <div aria-hidden="true" class=${menuGroupLabel}>${group.label}</div>
                  ${this.options(group, snap.activeIndex, tree)}
                </div>`
              : html`${this.options(group, snap.activeIndex, tree)}`,
        )}
        ${snap.hint !== null
          ? html`<p class="px-3 py-6 text-center text-sm text-muted-foreground">${snap.hint}</p>`
          : nothing}
      </div>`;
  }

  private form(form: FormState, strings: ShellStrings): TemplateResult {
    const { switcher } = this.shell;
    const headingId = `${FORM_ID}-heading`;
    const fieldId = (name: string) => `${FORM_ID}-${name}`;
    const submit = () => {
      const first = switcher.run();
      if (first !== undefined) document.getElementById(fieldId(first))?.focus();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      submit();
    };
    const { command } = form;
    return html`<form
      id=${FORM_ID}
      aria-labelledby=${headingId}
      novalidate
      class="flex min-h-0 flex-col"
      @submit=${(event: Event) => {
        event.preventDefault();
      }}
      @keydown=${onKeyDown}
    >
      <div class="shrink-0 border-b border-border p-3">
        <h2 id=${headingId} class="text-sm font-semibold text-foreground">${command.title}</h2>
        ${command.target
          ? html`<p class="truncate text-xs text-muted-foreground">${command.target}</p>`
          : nothing}
      </div>
      <div class="space-y-3 p-3">
        ${command.fields.map((field) => {
          const id = fieldId(field.name);
          const invalid = form.invalid[field.name];
          if (field.kind === "boolean" && !field.options) {
            return html`<label class="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                .checked=${live(form.values[field.name] === true)}
                class=${fieldCheckbox}
                @change=${(event: Event) => {
                  switcher.setField(field.name, checkedOf(event));
                }}
              />
              ${field.label}
            </label>`;
          }
          const control = field.options
            ? html`<select
                id=${id}
                .value=${live(text(form.values[field.name]) || "0")}
                class=${cn(fieldSelect, "mt-1 w-full")}
                @change=${(event: Event) => {
                  switcher.setField(field.name, valueOf(event));
                }}
              >
                ${field.options.map(
                  (value, k) => html`<option value=${String(k)}>${String(value)}</option>`,
                )}
              </select>`
            : html`<input
                  id=${id}
                  type=${field.kind === "string" ? "text" : "number"}
                  .value=${live(text(form.values[field.name]))}
                  aria-invalid=${invalid ? "true" : nothing}
                  aria-describedby=${invalid ? `${id}-message` : nothing}
                  class=${cn(fieldInput, "mt-1 w-full")}
                  @input=${(event: Event) => {
                    switcher.setField(field.name, valueOf(event));
                  }}
                />
                ${invalid
                  ? html`<p
                      id=${`${id}-message`}
                      ${textContent(invalid)}
                      class="mt-1 text-xs text-destructive"
                    ></p>`
                  : nothing}`;
          return html`<div>
            <label for=${id} class="text-sm text-foreground">${field.label}</label>
            ${control}
          </div>`;
        })}
        ${form.error
          ? html`<p role="alert" class="text-sm text-destructive">${form.error}</p>`
          : nothing}
      </div>
      <div class="flex shrink-0 justify-end gap-2 border-t border-border p-3">
        <button type="button" class=${BUTTON} @click=${this.back}>${strings.commandBack}</button>
        <button type="button" class=${PRIMARY} @click=${submit}>${strings.commandRun}</button>
      </div>
    </form>`;
  }

  protected override render(): unknown {
    const snap = this.snapshot?.value;
    const tree = this.tree?.value;
    if (!snap?.open || !tree) return nothing;
    const { strings } = this.shell.context.config;
    const content = html`${snap.form
        ? keyed(snap.form.command, this.form(snap.form, strings))
        : this.list(snap, tree, strings)}
      <div aria-live="polite" class="sr-only">${snap.announcement}</div>`;
    return keyed(
      snap.session,
      html`<chlorofil-lit-modal
        .label=${jumpLabel(strings)}
        .placement=${"top"}
        .initialFocus=${() => this.input}
        .onDismiss=${this.dismiss}
        .content=${content}
      ></chlorofil-lit-modal>`,
    );
  }
}
