<script lang="ts">
  /**
   * A table cell's inline editor (spec 03-views §3.2), as the React shell's `CellInput`: a
   * checkbox or a select commits on change, a text or number input on Enter or blur (Escape drops
   * the draft); only a value that differs from the cell's is committed. A checkbox and a select
   * show the cell's value again until the commit changes it, so a refused one leaves nothing
   * behind. Keys and clicks stay in the cell.
   */
  import type { JsonValue } from "@/core";
  import { cn } from "@/lib/cn";
  import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
  import { type CellEditor, editorValue, textOf } from "@/shell-common/layouts";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";

  let {
    editor,
    value,
    label,
    oncommit,
  }: {
    editor: CellEditor;
    value?: JsonValue | undefined;
    label: string;
    oncommit?: (value: JsonValue | undefined) => void;
  } = $props();
  const shown = $derived(textOf(value));
  let draft: string | null = $state(null);
  const options = $derived((editor.options ?? []).map((option) => textOf(option)));
  const commit = (raw: string | boolean) => {
    draft = null;
    const next = editorValue(editor, raw);
    if (textOf(next) === shown) return;
    oncommit?.(next);
  };
  const stop = (event: Event) => event.stopPropagation();
  const onKeydown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Enter" && event.currentTarget instanceof HTMLInputElement) {
      commit(event.currentTarget.value);
    }
    if (event.key === "Escape") draft = null;
  };
  const onBlur = (event: FocusEvent) => {
    if (draft !== null) commit(inputValue(event));
  };
</script>

{#if editor.kind === "boolean"}
  <input
    type="checkbox"
    aria-label={label}
    class={fieldCheckbox}
    checked={value === true}
    onclick={stop}
    onchange={(event) => {
      commit(inputChecked(event));
      event.currentTarget.checked = value === true;
    }}
  />
{:else if editor.kind === "select"}
  <select
    aria-label={label}
    class={cn(fieldSelect, "w-36")}
    value={shown}
    onclick={stop}
    onkeydown={stop}
    onchange={(event) => {
      commit(inputValue(event));
      event.currentTarget.value = shown;
    }}
  >
    {#if shown === ""}
      <option value="">—</option>
    {/if}
    {#each options as option (option)}
      <option value={option}>{option}</option>
    {/each}
  </select>
{:else}
  <input
    type={editor.kind === "number" ? "number" : "text"}
    aria-label={label}
    class={cn(fieldInput, "w-36")}
    value={draft ?? shown}
    onclick={stop}
    oninput={(event) => {
      draft = inputValue(event);
    }}
    onblur={onBlur}
    onkeydown={onKeydown}
  />
{/if}
