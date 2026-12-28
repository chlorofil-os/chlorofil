/**
 * The History dialog of a card (spec 07-commands §7.3, decision 162; historyController.ts),
 * `<chlorofil-lit-history-dialog>`: who changed it, when and what, newest first, the subtree switch
 * and Restore on an entry.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import type { CardId } from "@/core";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldCheckbox, sheetScroll, toastAction } from "@/shell-common/classes";
import {
  createHistoryController,
  type HistoryController,
  type HistorySnapshot,
} from "@/shell-common/historyController";
import { localDateTime } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked } from "@/shell-common/inputEvents";
import { ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

export class LitHistoryDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  onClose: (() => void) | undefined;
  private history: HistoryController | undefined;
  private view: ControllerState<HistorySnapshot> | undefined;
  private readonly titleId = uniqueId();

  override connectedCallback(): void {
    if (!this.history) {
      this.history = createHistoryController(this.shell.context, this.cardId);
      this.view = new ControllerState(this, this.history);
      new ControllerStart(this, this.history);
    }
    super.connectedCallback();
  }

  private readonly close = () => {
    this.onClose?.();
  };

  protected override render(): TemplateResult | typeof nothing {
    const { history } = this;
    const view = this.view?.value;
    if (!history || !view) return nothing;
    const { strings } = this.shell.context.config;
    const { title, subtree, rows, empty, error } = view;
    const content = html`<h2 id=${this.titleId} class="text-lg font-semibold text-foreground">
        ${title}
      </h2>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          data-history-subtree=""
          .checked=${live(subtree)}
          class=${fieldCheckbox}
          @change=${(event: Event) => {
            history.setSubtree(inputChecked(event));
          }}
        />
        ${strings.historySubtree}
      </label>
      <p aria-live="polite" class="text-sm text-destructive empty:hidden">${error}</p>
      <ol data-sheet="history" tabindex="0" class=${cn("flex flex-col gap-2", sheetScroll)}>
        ${empty
          ? html`<li class="text-sm italic text-muted-foreground">${strings.historyEmpty}</li>`
          : nothing}
        ${repeat(
          rows,
          (row) => row.id,
          (row) =>
            html`<li
              data-history-entry=${row.id}
              class="flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm"
            >
              <div class="min-w-0 flex-1">
                <p class="text-xs text-muted-foreground">${localDateTime(row.at)} · ${row.who}</p>
                <p class="font-medium">${row.what}</p>
                ${row.fields
                  ? html`<p class="text-xs text-muted-foreground">${row.fields}</p>`
                  : nothing}
              </div>
              ${row.restorable
                ? html`<button
                    type="button"
                    data-history-restore=""
                    class=${toastAction}
                    @click=${() => {
                      history.restore(row.id);
                    }}
                  >
                    ${strings.historyRestore}
                  </button>`
                : nothing}
            </li>`,
        )}
      </ol>
      <div class="flex justify-end">
        <button type="button" class=${textButton()} @click=${this.close}>${strings.close}</button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.titleId}
      .panelClass=${"flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"}
      .onDismiss=${this.close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}
