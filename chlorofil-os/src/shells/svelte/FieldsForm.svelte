<script lang="ts">
  /**
   * The generic form of a card's runtime fields (spec 03-views §3.4, decision 166), in the Settings
   * dialog and where a view calls `ctx.mountFields`, as the React shell's `FieldsForm`: a section
   * headed "Fields" with one row per field of the parent's `fieldsFor` schema
   * (`data-fields-form`), disabled on a read-only card; nothing while no schema applies.
   */
  import { type CardId, selectReadOnly } from "@/core";
  import { fieldForm } from "@/shell-common/fields";
  import { useTree } from "./dialogs.svelte";
  import { workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import FieldRow from "./FieldRow.svelte";

  let { shell, cardId }: { shell: SvelteShell; cardId: CardId } = $props();
  const tree = useTree(shell);
  const form = $derived(fieldForm(tree.current, cardId) ?? []);
  const readOnly = workspaceCurrent(shell.context.store, (state) => selectReadOnly(state, cardId));
  const uid = $props.id();
  const headingId = `${uid}-heading`;
  const { strings } = shell.context.config;
</script>

{#if form.length > 0}
  <section aria-labelledby={headingId} data-fields-form={cardId} class="flex flex-col gap-3">
    <h3 id={headingId} class="text-sm font-semibold text-foreground">{strings.fieldsHeading}</h3>
    {#each form as control (control.field.name)}
      <FieldRow {shell} {cardId} {control} readOnly={readOnly.current} />
    {/each}
  </section>
{/if}
