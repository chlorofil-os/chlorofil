/**
 * The History dialog of a card (spec 07-commands §7.3, decision 162),
 * `<chlorofil-lit-history-dialog>`, as the Solid shell's `HistoryDialog` and dialogs.ts
 * `useHistory`: who changed it, when and what, newest first (`data-history-entry`), the subtree
 * switch (`data-history-subtree`); `workspace.card.history` (the subtree's with the switch on) is
 * read again after every workspace change while open, the latest read winning. Restore
 * (`data-history-restore`) on an entry writes the version it left back; a refusal shows in the
 * polite line.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { type CardHistoryEntry, type CardId, type CardNode, selectNode } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldCheckbox, sheetScroll, toastAction } from "@/shell-common/classes";
import { historyFailed, historyRows, loadHistory, restoreVersion } from "@/shell-common/history";
import { fill, localDateTime, refusalText } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked } from "@/shell-common/inputEvents";
import { ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

export class LitHistoryDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
    subtree: { state: true },
    entries: { state: true },
    error: { state: true },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  onClose: (() => void) | undefined;
  declare subtree: boolean;
  declare entries: readonly CardHistoryEntry[] | null;
  declare error: string;
  private tree: WorkspaceController<CardNode> | undefined;
  private read = 0;
  private readFor: { tree: CardNode; subtree: boolean } | undefined;
  private readonly titleId = uniqueId();

  constructor() {
    super();
    this.subtree = false;
    this.entries = null;
    this.error = "";
  }

  override connectedCallback(): void {
    this.tree ??= new WorkspaceController(this, this.shell.context.store, (state) => state.tree);
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.read += 1;
    this.readFor = undefined;
  }

  protected override willUpdate(): void {
    const tree = this.tree?.value;
    if (!tree) return;
    const was = this.readFor;
    if (was?.tree === tree && was.subtree === this.subtree) return;
    this.readFor = { tree, subtree: this.subtree };
    const { registry, config } = this.shell.context;
    const mine = (this.read += 1);
    void loadHistory(registry, this.cardId, this.subtree).then((list) => {
      if (mine !== this.read) return;
      if (historyFailed(list)) this.error = refusalText(config.strings, list);
      else this.entries = list;
    });
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private restore(entryId: string): void {
    const { registry, config } = this.shell.context;
    void restoreVersion(registry, this.cardId, entryId).then((outcome) => {
      this.error = outcome === true ? "" : refusalText(config.strings, outcome);
    });
  }

  protected override render(): TemplateResult | typeof nothing {
    const tree = this.tree?.value;
    if (!tree) return nothing;
    const { registry, config } = this.shell.context;
    const { strings } = config;
    const entries = this.entries;
    const rows = entries ? historyRows(registry, strings, this.cardId, entries) : [];
    const content = html`<h2 id=${this.titleId} class="text-lg font-semibold text-foreground">
        ${fill(strings.historyTitle, { title: selectNode(tree, this.cardId)?.title ?? "" })}
      </h2>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          data-history-subtree=""
          .checked=${live(this.subtree)}
          class=${fieldCheckbox}
          @change=${(event: Event) => {
            this.subtree = inputChecked(event);
          }}
        />
        ${strings.historySubtree}
      </label>
      <p aria-live="polite" class="text-sm text-destructive empty:hidden">${this.error}</p>
      <ol data-sheet="history" tabindex="0" class=${cn("flex flex-col gap-2", sheetScroll)}>
        ${entries?.length === 0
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
                      this.restore(row.id);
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
