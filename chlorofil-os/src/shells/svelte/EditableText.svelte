<script lang="ts">
  /**
   * A card title that can be renamed in place (spec 05-shell §4.3), as the React shell's
   * `EditableText`: a button showing the title (`hint` its tooltip) that turns into an input on a
   * click or `startEditing` (exported, the target of `ui.card.beginRename`). Enter or blur commits
   * the trimmed draft through `onchange`, an unchanged one too; a whitespace-only draft reverts
   * (DS §2.2); until something is typed the input follows `value`, a typed draft stays when it
   * changes; the draft is capped at `maxLength` after trimming. Enter and Escape are consumed
   * (the shell must not also zoom out, spec 05-shell §2.4), and focus returns where the edit
   * started, else to the title. Not editable: plain text.
   */
  import { tick } from "svelte";
  import { capTitleDraft, MAX_TITLE_LENGTH } from "@/core";
  import { cn } from "@/lib/cn";
  import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
  import { watch } from "./reactive.svelte";

  let {
    value,
    editable = true,
    textClass = "",
    textId,
    maxLength = MAX_TITLE_LENGTH,
    label = "Card title",
    hint = "Click to rename",
    onchange,
  }: {
    value: string;
    editable?: boolean;
    textClass?: string;
    textId?: string | undefined;
    maxLength?: number;
    label?: string;
    hint?: string;
    onchange?: (title: string) => void;
  } = $props();
  let editing = $state(false);
  let draft: string | null = $state(null);
  let input: HTMLInputElement | undefined = $state();
  let display: HTMLButtonElement | undefined = $state();
  let returnTo: FocusTarget | null = null;
  let restore = false;

  watch(
    () => editing,
    async (now) => {
      await tick();
      if (now) {
        input?.focus();
        input?.select();
        return;
      }
      if (!restore) return;
      restore = false;
      const target = returnTo;
      returnTo = null;
      (target?.isConnected ? target : display)?.focus();
    },
  );

  const begin = (from: FocusTarget | null) => {
    returnTo = from;
    draft = null;
    editing = true;
  };
  const commit = () => {
    if (!editing) return;
    const next = (draft ?? value).trim();
    draft = null;
    editing = false;
    if (next) onchange?.(next);
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
    event.preventDefault();
    event.stopPropagation();
    restore = true;
    if (event.key === "Enter") commit();
    else {
      draft = null;
      editing = false;
    }
  };
  const onInput = (event: Event) => {
    if (event.target instanceof HTMLInputElement) {
      draft = capTitleDraft(event.target.value, maxLength);
      if (event.target.value !== draft) event.target.value = draft;
    }
  };
  const base = "block w-full truncate text-left text-sm";

  /** Starts the rename in place (`ui.card.beginRename`); false when the title is not editable. */
  export function startEditing(): boolean {
    if (!editable) return false;
    begin(activeFocusTarget());
    return true;
  }
</script>

{#if !editable}
  <span id={textId} class={cn(base, "text-foreground", textClass)}>{value}</span>
{:else if editing}
  <input
    id={textId}
    bind:this={input}
    aria-label={label}
    value={draft ?? value}
    class={cn(base, "bg-transparent text-foreground outline-none", textClass)}
    oninput={onInput}
    onblur={commit}
    onkeydown={onKeydown}
  />
{:else}
  <button
    id={textId}
    bind:this={display}
    type="button"
    title={hint}
    class={cn(base, "text-foreground transition-colors hover:text-primary", textClass)}
    onclick={(event) => {
      event.stopPropagation();
      begin(null);
    }}
  >
    {value}
  </button>
{/if}
