<script lang="ts">
  /**
   * The History dialog of a card (spec 07-commands §7.3, decision 162; historyController.ts): who
   * changed it, when and what, newest first, the subtree switch and Restore on an entry.
   */
  import { onMount } from "svelte";
  import type { CardId } from "@/core";
  import { controllerStart, controllerState } from "@/bindings/svelte";
  import { createHistoryController } from "@/shell-common/historyController";
  import { cn } from "@/lib/cn";
  import { fieldCheckbox, sheetScroll, toastAction } from "@/shell-common/classes";
  import { localDateTime } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputChecked } from "@/shell-common/inputEvents";
  import type { SvelteShell } from "./shell";
  import ModalDialog from "./ModalDialog.svelte";

  let { shell, cardId, onclose }: { shell: SvelteShell; cardId: CardId; onclose?: () => void } =
    $props();
  const { strings } = shell.context.config;
  const history = createHistoryController(shell.context, cardId);
  onMount(() => controllerStart(history));
  const snapshot = controllerState(history);
  const view = $derived(snapshot.current);
  const uid = $props.id();
  const titleId = `${uid}-title`;
</script>

<ModalDialog
  labelledBy={titleId}
  panelClass="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
  ondismiss={() => onclose?.()}
>
  <h2 id={titleId} class="text-lg font-semibold text-foreground">{view.title}</h2>
  <label class="flex items-center gap-2 text-sm text-foreground">
    <input
      type="checkbox"
      data-history-subtree=""
      checked={view.subtree}
      class={fieldCheckbox}
      onchange={(event) => history.setSubtree(inputChecked(event))}
    />
    {strings.historySubtree}
  </label>
  <p aria-live="polite" class="text-sm text-destructive empty:hidden">{view.error}</p>
  <ol data-sheet="history" tabindex="0" class={cn("flex flex-col gap-2", sheetScroll)}>
    {#if view.empty}
      <li class="text-sm italic text-muted-foreground">{strings.historyEmpty}</li>
    {/if}
    {#each view.rows as row (row.id)}
      <li
        data-history-entry={row.id}
        class="flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm"
      >
        <div class="min-w-0 flex-1">
          <p class="text-xs text-muted-foreground">{localDateTime(row.at)} · {row.who}</p>
          <p class="font-medium">{row.what}</p>
          {#if row.fields}
            <p class="text-xs text-muted-foreground">{row.fields}</p>
          {/if}
        </div>
        {#if row.restorable}
          <button
            type="button"
            data-history-restore=""
            class={toastAction}
            onclick={() => history.restore(row.id)}
          >
            {strings.historyRestore}
          </button>
        {/if}
      </li>
    {/each}
  </ol>
  <div class="flex justify-end">
    <button type="button" class={textButton()} onclick={() => onclose?.()}>{strings.close}</button>
  </div>
</ModalDialog>
