<script lang="ts">
  /**
   * One control of the runtime field form (spec 03-views §3.4), as the React shell's `FieldRow`:
   * a checkbox, select (an enum), number, date or text input labelled by the field. A select,
   * checkbox or date commits at once, text and number on Enter or blur (fields.svelte.ts
   * `useFieldRow`); a refusal shows under it (`aria-invalid`, `aria-describedby`). Read-only cards
   * disable it.
   */
  import type { CardId } from "@/core";
  import { cn } from "@/lib/cn";
  import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
  import type { FieldControl } from "@/shell-common/fields";
  import { textOf } from "@/shell-common/layouts";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";
  import { useFieldRow } from "./fields.svelte";
  import type { SvelteShell } from "./shell";

  let {
    shell,
    cardId,
    control,
    readOnly = false,
  }: { shell: SvelteShell; cardId: CardId; control: FieldControl; readOnly?: boolean } =
    $props();
  const id = $props.id();
  const row = useFieldRow(shell, cardId, () => control);
  const common = $derived({
    id,
    disabled: readOnly,
    "data-field": control.field.name,
    "aria-invalid": row.message ? "true" : undefined,
    "aria-describedby": row.message ? `${id}-message` : undefined,
  });
  const inputType = $derived(
    control.control === "number" ? "number" : control.control === "date" ? "date" : "text",
  );
  const text = $derived(typeof row.value === "string" ? row.value : "");
  const onInput = (event: Event) => {
    row.draft = inputValue(event);
    if (control.control === "date") row.commit(inputValue(event));
  };
  const onBlur = (event: Event) => {
    if (row.draft !== null) row.commit(inputValue(event));
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") row.commit(inputValue(event));
  };
</script>

<div class="flex flex-col gap-1">
  {#if control.control === "checkbox"}
    <label for={id} class="flex items-center gap-2 text-sm text-foreground">
      <input
        type="checkbox"
        class={fieldCheckbox}
        checked={row.value === true}
        {...common}
        onchange={(event) => row.commit(inputChecked(event))}
      />
      {control.field.label}
    </label>
  {:else}
    <label for={id} class="text-xs font-medium text-muted-foreground">{control.field.label}</label>
    {#if control.control === "select"}
      <select
        class={cn(fieldSelect, "w-56")}
        value={text}
        {...common}
        onchange={(event) => row.commit(inputValue(event))}
      >
        {#if !control.field.required}
          <option value="">—</option>
        {/if}
        {#each control.field.options ?? [] as option, i (textOf(option))}
          <option value={String(i)}>{textOf(option)}</option>
        {/each}
      </select>
    {:else}
      <input
        type={inputType}
        class={cn(fieldInput, "w-56")}
        value={text}
        {...common}
        oninput={onInput}
        onblur={onBlur}
        onkeydown={onKeydown}
      />
    {/if}
  {/if}
  {#if row.message}
    <p id={`${id}-message`} role="alert" class="text-xs text-destructive">{row.message}</p>
  {/if}
</div>
