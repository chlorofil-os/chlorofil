/**
 * The generic form of a card's runtime fields (spec 03-views §3.4, decision 166),
 * `<chlorofil-lit-fields-form>`, in the Settings dialog and where a view calls `ctx.mountFields`
 * (`fieldsFormInto`), as the Solid shell's `FieldsForm`: a section headed "Fields" with one
 * `<chlorofil-lit-field-row>` per field of the parent's `fieldsFor` schema (`data-fields-form`),
 * disabled on a read-only card; nothing while no schema applies.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { type CardId, type Disposable, selectReadOnly, type WorkspaceState } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { fieldForm } from "@/shell-common/fields";
import { ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

export class LitFieldsForm extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private readonly headingId = uniqueId();

  override connectedCallback(): void {
    this.state ??= new WorkspaceController(this, this.shell.context.store, (now) => now);
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const state = this.state?.value;
    if (!state) return nothing;
    const form = fieldForm(state.tree, this.cardId);
    if (!form?.length) return nothing;
    const readOnly = selectReadOnly(state, this.cardId);
    return html`<section
      aria-labelledby=${this.headingId}
      data-fields-form=${this.cardId}
      class="flex flex-col gap-3"
    >
      <h3 id=${this.headingId} class="text-sm font-semibold text-foreground">
        ${this.shell.context.config.strings.fieldsHeading}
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
}

/** The fields form of card `id` in `el`, an element a view handed over, until it is unmounted. */
export function fieldsFormInto(el: HTMLElement, shell: LitShell, id: CardId): Disposable {
  const form = new LitFieldsForm();
  form.shell = shell;
  form.cardId = id;
  el.append(form);
  return {
    unmount: () => {
      form.remove();
    },
  };
}
