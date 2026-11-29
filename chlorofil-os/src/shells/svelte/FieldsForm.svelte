<script lang="ts">
  /**
   * The generic form of a card's runtime fields (spec 03-views §3.4, decision 166) in the Settings
   * dialog, as the React shell's `FieldsForm`: a section headed "Fields" with one row per field of
   * the parent's `fieldsFor` schema (`data-fields-form`); nothing while no schema applies.
   */
  import type { CardId } from "@/core";
  import { useFieldsForm } from "./fields.svelte";
  import type { SvelteShell } from "./shell";
  import FieldRow from "./FieldRow.svelte";

  let {
    shell,
    cardId,
    readOnly = false,
  }: { shell: SvelteShell; cardId: CardId; readOnly?: boolean } = $props();
  const form = useFieldsForm(shell, cardId);
  const uid = $props.id();
  const headingId = `${uid}-heading`;
  const { strings } = shell.context.config;
</script>

{#if form.current.length > 0}
  <section aria-labelledby={headingId} data-fields-form={cardId} class="flex flex-col gap-3">
    <h3 id={headingId} class="text-sm font-semibold text-foreground">{strings.fieldsHeading}</h3>
    {#each form.current as control (control.field.name)}
      <FieldRow {shell} {cardId} {control} {readOnly} />
    {/each}
  </section>
{/if}
