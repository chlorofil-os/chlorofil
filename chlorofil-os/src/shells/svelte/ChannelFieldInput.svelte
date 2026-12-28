<script lang="ts">
  /**
   * One generated input of a channel form (spec 07-commands §10 subset), as the React shell's
   * `FieldInput`: a checkbox, a select (an enum) or a typed input with its label (" *" when
   * required), description and error (`data-field`, `data-field-error`, `aria-invalid`,
   * `aria-describedby`).
   */
  import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
  import type { ChannelField } from "@/shell-common/notifications";
  import type { ShellStrings } from "@/shell-common/strings";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";

  let {
    field,
    value,
    error,
    strings,
    placeholder,
    onchange,
  }: {
    field: ChannelField;
    value?: string | boolean | undefined;
    error?: "required" | "invalid" | undefined;
    strings: ShellStrings;
    placeholder?: string | undefined;
    onchange?: (value: string | boolean) => void;
  } = $props();
  const id = $props.id();
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const described = $derived(error ? errorId : field.description ? helpId : undefined);
  const label = $derived(`${field.label}${field.required ? " *" : ""}`);
  const text = $derived(typeof value === "string" ? value : "");
</script>

{#if field.input === "checkbox"}
  <label class="flex items-center gap-2 text-sm text-foreground" data-field={field.name}>
    <input
      type="checkbox"
      class={fieldCheckbox}
      checked={value === true}
      onchange={(event) => onchange?.(inputChecked(event))}
    />
    {label}
  </label>
{:else}
  <div class="flex flex-col gap-1" data-field={field.name}>
    <label for={id} class="text-xs text-muted-foreground">{label}</label>
    {#if field.input === "select"}
      <select
        {id}
        class={fieldSelect}
        value={text}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={described}
        onchange={(event) => onchange?.(inputValue(event))}
      >
        <option value=""></option>
        {#each field.options ?? [] as option (option)}
          <option value={option}>{option}</option>
        {/each}
      </select>
    {:else}
      <input
        {id}
        type={field.input}
        class={fieldInput}
        value={text}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={described}
        {placeholder}
        step={field.integer ? 1 : undefined}
        oninput={(event) => onchange?.(inputValue(event))}
      />
    {/if}
    {#if field.description && !error}
      <p id={helpId} class="text-xs text-muted-foreground">{field.description}</p>
    {/if}
    {#if error}
      <p id={errorId} data-field-error={error} class="text-xs text-destructive">
        {error === "required" ? strings.fieldRequired : strings.fieldInvalid}
      </p>
    {/if}
  </div>
{/if}
