/**
 * The History dialog of a card (spec 07-commands §7.3, decision 162), as the React shell's: who
 * changed it, when and what, newest first (`data-history-entry`), the subtree switch
 * (`data-history-subtree`), read again after every change while open (dialogs.ts `useHistory`);
 * Restore (`data-history-restore`) on an entry writes the version it left back.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX, Show } from "solid-js";
import type { CardId } from "@/core";
import { cn } from "@/lib/cn";
import { fieldCheckbox, sheetScroll, toastAction } from "@/shell-common/classes";
import { localDateTime } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked } from "@/shell-common/inputEvents";
import { useHistory } from "./dialogs";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";
import { ModalDialog } from "./ModalDialog";

export function HistoryDialog(props: {
  shell: SolidShell;
  cardId: CardId;
  onClose: () => void;
}): JSX.Element {
  const { strings } = props.shell.context.config;
  const history = useHistory(props.shell, props.cardId);
  const titleId = createUniqueId();
  const close = () => {
    props.onClose();
  };
  return (
    <ModalDialog
      labelledBy={titleId}
      panelClass="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
      onDismiss={close}
    >
      <h2 id={titleId} class="text-lg font-semibold text-foreground">
        {history.title()}
      </h2>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          data-history-subtree=""
          checked={history.subtree()}
          class={fieldCheckbox}
          on:change={(event) => {
            history.setSubtree(inputChecked(event));
          }}
        />
        {strings.historySubtree}
      </label>
      <p aria-live="polite" class="text-sm text-destructive empty:hidden">
        {history.error()}
      </p>
      <ol data-sheet="history" tabindex="0" class={cn("flex flex-col gap-2", sheetScroll)}>
        <Show when={history.entries()?.length === 0}>
          <li class="text-sm italic text-muted-foreground">{strings.historyEmpty}</li>
        </Show>
        <KeyedFor each={history.rows()} by={(row) => row.id}>
          {(row) => (
            <li
              data-history-entry={row().id}
              class="flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm"
            >
              <div class="min-w-0 flex-1">
                <p class="text-xs text-muted-foreground">
                  {localDateTime(row().at)} · {row().who}
                </p>
                <p class="font-medium">{row().what}</p>
                <Show when={row().fields}>
                  <p class="text-xs text-muted-foreground">{row().fields}</p>
                </Show>
              </div>
              <Show when={row().restorable}>
                <button
                  type="button"
                  data-history-restore=""
                  class={toastAction}
                  on:click={() => {
                    history.restore(row().id);
                  }}
                >
                  {strings.historyRestore}
                </button>
              </Show>
            </li>
          )}
        </KeyedFor>
      </ol>
      <div class="flex justify-end">
        <button type="button" class={textButton()} on:click={close}>
          {strings.close}
        </button>
      </div>
    </ModalDialog>
  );
}
