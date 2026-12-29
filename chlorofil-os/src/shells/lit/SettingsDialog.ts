/**
 * The Settings dialog of a card (spec 05-shell §4.4): the fixed rows, the runtime fields form while
 * a schema applies, then the type's `views.settings` if it has one. A card that is gone draws
 * nothing.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { ref } from "lit/directives/ref.js";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardId,
  type CardView,
  type FullContext,
  type Lazy,
  messageOf,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { type FieldControl, fieldForm } from "@/shell-common/fields";
import { textOf } from "@/shell-common/layouts";
import { settingsRows, settingsTitle } from "@/shell-common/settings";
import { mountCardView } from "@/shell-common/viewMount";
import { settingsViewOf } from "@/shell-common/settingsView";
import {
  createFieldRowController,
  type FieldRowController,
  type FieldRowSnapshot,
} from "@/shell-common/fieldRowController";
import { iconButton } from "./controls";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { Flash } from "./dialogState";
import { ShellElement, uniqueId } from "./element";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { VIEW_BOX } from "@/shell-common/cardViewParts";
import { fieldsFormInto } from "./FieldsForm";
import { LazyView } from "./views";

export class LitSettingsDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  onClose: (() => void) | undefined;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private readonly copied = new Flash(this, 2000);
  private readonly titleId = uniqueId();

  constructor() {
    super();
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    this.state ??= new WorkspaceController(this, this.shell.context.store, (now) => now);
    super.connectedCallback();
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private readonly copyId = () =>
    void copyText(this.cardId).then((ok) => {
      if (ok) this.copied.flash();
    });

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    const node = state && selectNode(state.tree, this.cardId);
    if (!state || !node) return nothing;
    const shell = this.shell;
    const { config } = shell.context;
    const { strings } = config;
    const rows = settingsRows(config, state.tree, node);
    const view = settingsViewOf(node, strings);
    const copied = this.copied.on;
    const content = html`<h2 id=${this.titleId} class="text-lg font-semibold text-foreground">
        ${settingsTitle(node)}
      </h2>
      ${rows.length > 0
        ? html`<dl class="mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
            ${repeat(
              rows,
              (row) => row.row,
              (row) =>
                html`<div class="contents">
                  <dt class="text-muted-foreground">${row.label}</dt>
                  ${row.row === "uuid"
                    ? html`<dd class="flex min-w-0 items-center gap-1">
                        <span
                          data-settings-uuid=""
                          class="min-w-0 truncate font-mono text-xs text-foreground"
                          title=${node.id}
                          >${node.id}</span
                        >
                        ${iconButton({
                          size: "xs",
                          icon: copied ? "check" : "copy",
                          label: copied ? strings.idCopied : strings.copyId,
                          resolver: shell.iconResolver,
                          buttonClass: "shrink-0",
                          onPress: this.copyId,
                        })}
                      </dd>`
                    : html`<dd class="min-w-0 break-words text-foreground">${row.value}</dd>`}
                </div>`,
            )}
          </dl>`
        : nothing}
      ${fieldForm(state.tree, node.id)?.length
        ? html`<div class="mt-4">
            <chlorofil-lit-fields-form
              .shell=${shell}
              .cardId=${node.id}
            ></chlorofil-lit-fields-form>
          </div>`
        : nothing}
      ${view
        ? html`<chlorofil-lit-settings-view
            .shell=${shell}
            .cardId=${node.id}
            .view=${view}
          ></chlorofil-lit-settings-view>`
        : nothing}
      <div class="mt-6 flex justify-end">
        <button type="button" data-settings-close="" class=${textButton()} @click=${this.close}>
          ${strings.close}
        </button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.titleId}
      .initialFocus=${() => this.querySelector<HTMLElement>("[data-settings-close]")}
      .onDismiss=${this.close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}

/**
 * A type's `views.settings` in the Settings dialog, mounted with a full context; a view that fails
 * shows its message.
 */
export class LitSettingsView extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
    view: { attribute: false },
    thrown: { state: true },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  declare view: Lazy<CardView<FullContext>>;
  declare thrown: { readonly error: unknown } | null;
  private readonly lazy = new LazyView(this);
  private box: HTMLElement | undefined;
  private mounted: { box: HTMLElement; id: string; view: object; stop: () => void } | undefined;

  constructor() {
    super();
    this.thrown = null;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.mounted?.stop();
    this.mounted = undefined;
  }

  private readonly setBox = (el: Element | undefined) => {
    this.box = el instanceof HTMLElement ? el : undefined;
  };

  protected override willUpdate(): void {
    this.lazy.follow(this.view, this.shell, this.cardId, "full");
  }

  protected override updated(): void {
    const loaded = this.lazy.value;
    const view =
      loaded && loaded !== "loading" && !(loaded instanceof Error)
        ? (loaded as CardView<FullContext>)
        : undefined;
    const box = this.box;
    const current = this.mounted;
    if (current && current.box === box && current.id === this.cardId && current.view === view) {
      return;
    }
    current?.stop();
    this.mounted = undefined;
    if (!box || !view || this.thrown) return;
    const { store, registry } = this.shell.context;
    const stop = mountCardView({
      host: {
        store,
        registry,
        dev: import.meta.env.DEV,
        ...this.shell.views,
        mountLayout: () => ({ unmount: () => undefined }),
        mountChildIcons: () => ({ unmount: () => undefined }),
        mountFields: (el) => fieldsFormInto(el, this.shell, this.cardId),
      },
      id: this.cardId,
      size: "full",
      view,
      box,
      className: VIEW_BOX,
      onError: (error: unknown) => {
        this.thrown = { error };
      },
    });
    this.mounted = { box, id: this.cardId, view, stop };
  }

  protected override render(): TemplateResult {
    const loaded = this.lazy.value;
    const failure = this.thrown ?? (loaded instanceof Error ? { error: loaded } : null);
    return html`<div data-chlorofil-card=${this.cardId} class="mt-4 flex flex-col">
      ${failure
        ? html`<p role="alert" class="text-sm text-destructive">${messageOf(failure.error)}</p>`
        : html`<div ${ref(this.setBox)} class="flex flex-col"></div>`}
    </div>`;
  }
}

/**
 * One control of the runtime field form (spec 03-views §3.4) labelled by its field: a select,
 * checkbox or date commits at once, text and number on Enter or blur; a refusal shows under it.
 */
export class LitFieldRow extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
    control: { attribute: false },
    readOnly: { attribute: false },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  declare control: FieldControl;
  declare readOnly: boolean | undefined;
  private row: FieldRowController | undefined;
  private view: ControllerState<FieldRowSnapshot> | undefined;
  private readonly fieldId = uniqueId();

  override connectedCallback(): void {
    if (!this.row) {
      this.row = createFieldRowController(this.shell.context, this.cardId, () => this.control);
      this.view = new ControllerState(this, this.row);
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const { control, row, fieldId: id } = this;
    const view = this.view?.value;
    if (!row || !view) return nothing;
    const { draft, message: msg } = view;
    const value = draft ?? control.value;
    const text = typeof value === "string" ? value : "";
    const disabled = this.readOnly ?? false;
    const invalid = msg ? "true" : nothing;
    const described = msg ? `${id}-message` : nothing;
    const name = control.field.name;
    let body: TemplateResult;
    if (control.control === "checkbox") {
      body = html`<label for=${id} class="flex items-center gap-2 text-sm text-foreground">
        <input
          id=${id}
          type="checkbox"
          class=${fieldCheckbox}
          .checked=${live(value === true)}
          ?disabled=${disabled}
          data-field=${name}
          aria-invalid=${invalid}
          aria-describedby=${described}
          @change=${(event: Event) => {
            row.commit(inputChecked(event));
          }}
        />
        ${control.field.label}
      </label>`;
    } else if (control.control === "select") {
      body = html`<label for=${id} class="text-xs font-medium text-muted-foreground">
          ${control.field.label}
        </label>
        <select
          id=${id}
          class=${cn(fieldSelect, "w-56")}
          ?disabled=${disabled}
          data-field=${name}
          aria-invalid=${invalid}
          aria-describedby=${described}
          @change=${(event: Event) => {
            row.commit(inputValue(event));
          }}
        >
          ${control.field.required
            ? nothing
            : html`<option value="" .selected=${live(text === "")}>—</option>`}
          ${(control.field.options ?? []).map((option, i) => {
            const label = textOf(option);
            return html`<option value=${String(i)} .selected=${live(text === String(i))}>
              ${label}
            </option>`;
          })}
        </select>`;
    } else {
      const type =
        control.control === "number" ? "number" : control.control === "date" ? "date" : "text";
      body = html`<label for=${id} class="text-xs font-medium text-muted-foreground">
          ${control.field.label}
        </label>
        <input
          id=${id}
          type=${type}
          class=${cn(fieldInput, "w-56")}
          .value=${live(text)}
          ?disabled=${disabled}
          data-field=${name}
          aria-invalid=${invalid}
          aria-describedby=${described}
          @input=${(event: Event) => {
            row.input(inputValue(event));
          }}
          @blur=${(event: Event) => {
            row.blur(inputValue(event));
          }}
          @keydown=${(event: KeyboardEvent) => {
            if (event.key === "Enter") row.commit(inputValue(event));
          }}
        />`;
    }
    return html`<div class="flex flex-col gap-1">
      ${body}
      ${msg
        ? html`<p id=${`${id}-message`} role="alert" class="text-xs text-destructive">${msg}</p>`
        : nothing}
    </div>`;
  }
}
