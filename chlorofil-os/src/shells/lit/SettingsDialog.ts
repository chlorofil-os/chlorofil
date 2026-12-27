/**
 * The Settings dialog (spec 05-shell §4.4), `<chlorofil-lit-settings-dialog>`, opened by
 * `ui.settings.open`, as the Solid shell's `SettingsDialog`, `FieldsForm`, `FieldRow`,
 * `SettingsView`, fields.ts and dialogs.ts `useCardSettings`: the fixed rows of
 * shell-common/settings.ts (the UUID with a Copy card ID button that reads "Copied" for 2s), the
 * runtime fields form while a schema applies (spec 03-views §3.4, decision 166: a section headed
 * "Fields", `data-fields-form`, one `<chlorofil-lit-field-row>` per field), then the type's
 * `views.settings` (its worded one, if any) mounted in a `data-chlorofil-card` box
 * (`<chlorofil-lit-settings-view>`; a view that fails shows its message). Closes on Escape, the
 * backdrop or Close (focused first); focus returns to where it was. A card that is gone draws
 * nothing. A field row is a checkbox, select (an enum), number, date or text input labelled by
 * the field: a select, checkbox or date commits at once, text and number on Enter or blur; the
 * typed value is checked against the schema first (`parseFieldInput`), then saved by the one
 * `workspace.card.setData` (`fieldsCall`); a refusal keeps the draft and shows under it
 * (`aria-invalid`, `aria-describedby`). Read-only cards disable it.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { ref } from "lit/directives/ref.js";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardId,
  cardTypeStatus,
  type CardView,
  type FullContext,
  getCardType,
  type Lazy,
  messageOf,
  selectNode,
  selectReadOnly,
  type WorkspaceState,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { type FieldControl, fieldForm, fieldsCall, parseFieldInput } from "@/shell-common/fields";
import { textOf } from "@/shell-common/layouts";
import { settingsRows, settingsTitle } from "@/shell-common/settings";
import { resultText } from "@/shell-common/strings";
import { mountCardView } from "@/shell-common/viewMount";
import { wordedViewsOf } from "@/shell-common/wordedViews";
import { iconButton } from "./controls";
import { Flash, inputChecked, inputValue, textButton } from "./dialogState";
import { ShellElement, uniqueId } from "./element";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { VIEW_BOX } from "./CardView";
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
  private readonly fieldsId = uniqueId();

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

  private fieldsForm(state: WorkspaceState, readOnly: boolean): TemplateResult | typeof nothing {
    const form = fieldForm(state.tree, this.cardId) ?? [];
    if (form.length === 0) return nothing;
    const { strings } = this.shell.context.config;
    return html`<section
      aria-labelledby=${this.fieldsId}
      data-fields-form=${this.cardId}
      class="flex flex-col gap-3"
    >
      <h3 id=${this.fieldsId} class="text-sm font-semibold text-foreground">
        ${strings.fieldsHeading}
      </h3>
      ${repeat(
        form,
        (control) => control.field.name,
        (control) =>
          html`<chlorofil-lit-field-row
            .shell=${this.shell}
            .cardId=${this.cardId}
            .control=${control}
            .readOnly=${readOnly}
          ></chlorofil-lit-field-row>`,
      )}
    </section>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    const node = state && selectNode(state.tree, this.cardId);
    if (!state || !node) return nothing;
    const shell = this.shell;
    const { config } = shell.context;
    const { strings } = config;
    const rows = settingsRows(config, state.tree, node);
    const def = cardTypeStatus(node) === "ok" ? getCardType(node.type) : undefined;
    const view = def && (wordedViewsOf(def)?.(strings).settings ?? def.views.settings);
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
      <div class="mt-4 empty:hidden">${this.fieldsForm(state, selectReadOnly(state, node.id))}</div>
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

/** A type's `views.settings`, mounted with a full context in a `data-chlorofil-card` box. */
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

/** One control of the runtime field form (see the file header). */
export class LitFieldRow extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
    control: { attribute: false },
    readOnly: { attribute: false },
    draft: { state: true },
    message: { state: true },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  declare control: FieldControl;
  declare readOnly: boolean | undefined;
  declare draft: string | boolean | null;
  declare message: string;
  private readonly fieldId = uniqueId();

  constructor() {
    super();
    this.draft = null;
    this.message = "";
  }

  private commit(raw: string | boolean): void {
    const { context } = this.shell;
    this.draft = null;
    const node = selectNode(context.store.getState().tree, this.cardId);
    if (!node) return;
    const now = this.control;
    const parsed = parseFieldInput(now, raw);
    if ("message" in parsed) {
      this.draft = raw;
      this.message = parsed.message;
      return;
    }
    const call = fieldsCall(node, { [now.field.name]: parsed.value });
    void callUi(context, call.tool, call.args).then((result) => {
      this.message = result.isError ? (resultText(context.config.strings, result) ?? "") : "";
      if (result.isError) this.draft = raw;
    });
  }

  protected override render(): TemplateResult {
    const control = this.control;
    const id = this.fieldId;
    const value = this.draft ?? control.value;
    const text = typeof value === "string" ? value : "";
    const disabled = this.readOnly ?? false;
    const invalid = this.message ? "true" : nothing;
    const described = this.message ? `${id}-message` : nothing;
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
            this.commit(inputChecked(event));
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
            this.commit(inputValue(event));
          }}
        >
          ${control.field.required
            ? nothing
            : html`<option value="" ?selected=${text === ""}>—</option>`}
          ${(control.field.options ?? []).map((option, i) => {
            const label = textOf(option);
            return html`<option value=${String(i)} ?selected=${text === String(i)}>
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
            this.draft = inputValue(event);
            if (control.control === "date") this.commit(inputValue(event));
          }}
          @blur=${(event: Event) => {
            if (this.draft !== null) this.commit(inputValue(event));
          }}
          @keydown=${(event: KeyboardEvent) => {
            if (event.key === "Enter") this.commit(inputValue(event));
          }}
        />`;
    }
    const msg = this.message;
    return html`<div class="flex flex-col gap-1">
      ${body}
      ${msg
        ? html`<p id=${`${id}-message`} role="alert" class="text-xs text-destructive">${msg}</p>`
        : nothing}
    </div>`;
  }
}
