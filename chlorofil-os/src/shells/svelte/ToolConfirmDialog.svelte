<script lang="ts">
  /**
   * The command registry's confirmation (spec 07-commands §4), as the React shell's
   * `ToolConfirmDialog`, what the dialog queue's `confirm` slot opens: tool title, caller, target
   * card number (where the shell shows it) and title, and behind a "Details" disclosure the
   * arguments as formatted JSON, strings cut at 200 characters with a "Show all" toggle. Cancel is
   * the default button; closing in any other way declines. Mounted once per request (keyed), so
   * the disclosure starts closed for each. Every word is the shell's `strings`
   * (shell-common/confirm.ts through dialogs.svelte.ts `toolConfirmText`).
   */
  import type { ConfirmAnswer, ConfirmRequest } from "@/core";
  import { cn } from "@/lib/cn";
  import { focusRing, scrollArea } from "@/shell-common/classes";
  import { textButton, toolConfirmText } from "@/shell-common/dialogParts";
  import type { SvelteShell } from "./shell";
  import ConfirmDialog from "./ConfirmDialog.svelte";

  let {
    shell,
    request,
    onanswer,
  }: {
    shell: SvelteShell;
    request: ConfirmRequest;
    onanswer?: (confirmed: ConfirmAnswer) => void;
  } = $props();
  const { strings } = shell.context.config;
  const text = $derived(toolConfirmText(shell.context, request));
  let showAll = $state(false);
  let detailsOpen = $state(false);
  const onToggle = (event: Event) => {
    detailsOpen =
      event.currentTarget instanceof HTMLDetailsElement && event.currentTarget.open;
  };
</script>

<ConfirmDialog
  title={text.title}
  message={text.message}
  confirmLabel={strings.allow}
  cancelLabel={strings.cancel}
  confirmAnswer="once"
  oncancel={() => onanswer?.(false)}
  onconfirm={() => onanswer?.(true)}
>
  {#snippet actions()}
    {#if request.remember}
      <button
        type="button"
        data-confirm-answer="session"
        class={textButton()}
        onclick={() => onanswer?.("session")}
      >
        {strings.allowSession}
      </button>
      <button
        type="button"
        data-confirm-answer="always"
        class={textButton()}
        onclick={() => onanswer?.("always")}
      >
        {strings.allowAlways}
      </button>
    {/if}
  {/snippet}
  <details open={detailsOpen} class="mt-3" ontoggle={onToggle}>
    <summary
      class={cn(
        "w-fit cursor-pointer rounded-sm text-xs text-muted-foreground hover:text-foreground",
        focusRing,
      )}
    >
      {strings.confirmDetails}
    </summary>
    <pre
      class={cn(
        "mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-background p-3 font-mono text-xs text-foreground",
        scrollArea,
      )}>{showAll ? text.full : text.short}</pre>
    {#if text.full !== text.short}
      <button
        type="button"
        class={cn("mt-1 rounded-sm text-xs text-primary hover:underline", focusRing)}
        onclick={() => {
          showAll = !showAll;
        }}
      >
        {showAll ? strings.showLess : strings.showAll}
      </button>
    {/if}
  </details>
</ConfirmDialog>
