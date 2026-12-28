/**
 * The conflict dialog (spec 06-persistence-sync §7), `<chlorofil-lit-conflict-dialog>`, as the
 * Solid shell's `ConflictDialog` and banners.ts `useConflicts`, what the dialog queue's
 * `conflicts` slot opens: per card its title, the fields changed on both sides, "Keep mine" (the
 * local values replace the server's) and "Keep theirs". Closing keeps theirs for every card still
 * listed (the losing local values are held only until the dialog closes); it calls `onClose`
 * itself once the list is empty.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { selectSyncStatus, type SyncStatus } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { fill } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

export class LitConflictDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
  };

  declare shell: LitShell;
  onClose: (() => void) | undefined;
  private status: WorkspaceController<SyncStatus> | undefined;
  private readonly ids = { title: uniqueId(), body: uniqueId() };

  override connectedCallback(): void {
    this.status ??= new WorkspaceController(this, this.shell.context.store, selectSyncStatus);
    super.connectedCallback();
  }

  protected override updated(): void {
    if (this.status?.value.conflicts.length === 0) this.onClose?.();
  }

  private readonly dismiss = () => {
    for (const { id } of this.status?.value.conflicts ?? []) {
      this.shell.resolveConflict(id, "theirs");
    }
    this.onClose?.();
  };

  protected override render(): TemplateResult | typeof nothing {
    const conflicts = this.status?.value.conflicts ?? [];
    if (conflicts.length === 0) return nothing;
    const shell = this.shell;
    const { strings } = shell.context.config;
    const content = html`<h2 id=${this.ids.title} class="text-lg font-semibold text-foreground">
        ${strings.conflictTitle}
      </h2>
      <p id=${this.ids.body} class="mt-2 text-sm text-muted-foreground">${strings.conflictBody}</p>
      <ul class="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
        ${repeat(
          conflicts,
          (conflict) => conflict.id,
          (conflict) =>
            html`<li
              aria-label=${conflict.title}
              class="flex items-center gap-3 rounded-md border border-border p-3"
            >
              <div class="min-w-0 flex-1">
                <div class="truncate text-sm font-medium text-foreground">${conflict.title}</div>
                <div class="truncate text-xs text-muted-foreground">
                  ${fill(strings.conflictFields, { fields: conflict.fields.join(", ") })}
                </div>
              </div>
              <button
                type="button"
                class=${textButton()}
                @click=${() => {
                  shell.resolveConflict(conflict.id, "mine");
                }}
              >
                ${strings.keepMine}
              </button>
              <button
                type="button"
                class=${textButton("primary")}
                @click=${() => {
                  shell.resolveConflict(conflict.id, "theirs");
                }}
              >
                ${strings.keepTheirs}
              </button>
            </li>`,
        )}
      </ul>
      <div class="mt-6 flex justify-end">
        <button type="button" class=${textButton()} @click=${this.dismiss}>${strings.close}</button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.ids.title}
      .describedBy=${this.ids.body}
      .onDismiss=${this.dismiss}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}
