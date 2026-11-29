<script lang="ts">
  /**
   * The quick switcher's argument form (spec 05-shell §7), as the React shell's `CommandForm`: the
   * command's remaining required arguments generated from its schema subset (text or number
   * inputs, a checkbox, a select for an enum) under its title and target. Enter or Run runs it
   * (`run` returns the first field with a message, which takes focus); a tool error stays on the
   * form as an alert; Back returns to the list. Values and checks are the switcher controller's.
   */
  import { onMount } from "svelte";
  import { cn } from "@/lib/cn";
  import {
    buttonBase,
    buttonVariant,
    fieldCheckbox,
    fieldInput,
    fieldSelect,
  } from "@/shell-common/classes";
  import type { ShellStrings } from "@/shell-common/strings";
  import type { FormState } from "@/shell-common/switcher";

  let {
    form,
    strings,
    formId,
    setField,
    run,
    onback,
  }: {
    form: FormState;
    strings: ShellStrings;
    formId: string;
    setField: (name: string, value: string | boolean) => void;
    run: () => string | undefined;
    onback?: () => void;
  } = $props();
  let root: HTMLFormElement | undefined = $state();
  const headingId = $derived(`${formId}-heading`);
  const fieldId = (name: string) => `${formId}-${name}`;
  onMount(() => root?.querySelector<HTMLElement>("input, select")?.focus());
  const submit = () => {
    const first = run();
    if (first !== undefined) document.getElementById(fieldId(first))?.focus();
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    submit();
  };
  const valueOf = (event: Event) =>
    event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
      ? event.target.value
      : "";
  const checkedOf = (event: Event) =>
    event.target instanceof HTMLInputElement ? event.target.checked : false;
  const text = (raw: string | boolean | undefined) => (typeof raw === "string" ? raw : "");
  const button = cn(buttonBase, buttonVariant.secondary);
  const primary = cn(buttonBase, buttonVariant.primary);
</script>

<form
  bind:this={root}
  aria-labelledby={headingId}
  novalidate
  class="flex min-h-0 flex-col"
  onsubmit={(event) => event.preventDefault()}
  onkeydown={onKeydown}
>
  <div class="shrink-0 border-b border-border p-3">
    <h2 id={headingId} class="text-sm font-semibold text-foreground">{form.command.title}</h2>
    {#if form.command.target}
      <p class="truncate text-xs text-muted-foreground">{form.command.target}</p>
    {/if}
  </div>
  <div class="space-y-3 p-3">
    {#each form.command.fields as field (field.name)}
      {#if field.kind === "boolean" && !field.options}
        <label class="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={form.values[field.name] === true}
            class={fieldCheckbox}
            onchange={(event) => setField(field.name, checkedOf(event))}
          />
          {field.label}
        </label>
      {:else}
        <div>
          <label for={fieldId(field.name)} class="text-sm text-foreground">{field.label}</label>
          {#if field.options}
            <select
              id={fieldId(field.name)}
              value={text(form.values[field.name]) || "0"}
              class={cn(fieldSelect, "mt-1 w-full")}
              onchange={(event) => setField(field.name, valueOf(event))}
            >
              {#each field.options as value, k (String(value))}
                <option value={String(k)}>{String(value)}</option>
              {/each}
            </select>
          {:else}
            <input
              id={fieldId(field.name)}
              type={field.kind === "string" ? "text" : "number"}
              value={text(form.values[field.name])}
              aria-invalid={form.invalid[field.name] ? "true" : undefined}
              aria-describedby={form.invalid[field.name]
                ? `${fieldId(field.name)}-message`
                : undefined}
              class={cn(fieldInput, "mt-1 w-full")}
              oninput={(event) => setField(field.name, valueOf(event))}
            />
          {/if}
          {#if form.invalid[field.name]}
            <p id={`${fieldId(field.name)}-message`} class="mt-1 text-xs text-destructive">
              {form.invalid[field.name]}
            </p>
          {/if}
        </div>
      {/if}
    {/each}
    {#if form.error}
      <p role="alert" class="text-sm text-destructive">{form.error}</p>
    {/if}
  </div>
  <div class="flex shrink-0 justify-end gap-2 border-t border-border p-3">
    <button type="button" class={button} onclick={() => onback?.()}>{strings.commandBack}</button>
    <button type="button" class={primary} onclick={submit}>{strings.commandRun}</button>
  </div>
</form>
