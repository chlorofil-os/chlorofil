<script lang="ts">
  /**
   * One control of the runtime field form (spec 03-views §3.4) labelled by its field: a select, checkbox or date
   * commits at once, text and number on Enter or blur; a refusal shows under it.
   */
  import type { CardId } from "@/core";
  import { controllerState } from "@/bindings/svelte";
  import { cn } from "@/lib/cn";
  import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
  import type { FieldControl } from "@/shell-common/fields";
  import { textOf } from "@/shell-common/layouts";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";
  import { createFieldRowController } from "@/shell-common/fieldRowController";
  import type { SvelteShell } from "./shell";

  let {
    shell,
    cardId,
    control,
    readOnly = false,
  }: { shell: SvelteShell; cardId: CardId; control: FieldControl; readOnly?: boolean } =
    $props();
  const id = $props.id();
  const row = createFieldRowController(shell.context, cardId, () => control);
  const snapshot = controllerState(row);
  const view = $derived(snapshot.current);
  const value = $derived(view.draft ?? control.value);
  const common = $derived({
    id,
    disabled: readOnly,
    "data-field": control.field.name,
    "aria-invalid": view.message ? "true" : undefined,
    "aria-describedby": view.message ? `${id}-message` : undefined,
  });
  const inputType = $derived(
    control.control === "number" ? "number" : control.control === "date" ? "date" : "text",
  );
  const text = $derived(typeof value === "string" ? value : "");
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
        checked={value === true}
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
        oninput={(event) => row.input(inputValue(event))}
        onblur={(event) => row.blur(inputValue(event))}
        onkeydown={onKeydown}
      />
    {/if}
  {/if}
  {#if view.message}
    <p id={`${id}-message`} role="alert" class="text-xs text-destructive">{view.message}</p>
  {/if}
</div>
