<script lang="ts">
  /**
   * The import's confirmation (spec 06-persistence-sync §3), as the React shell's `ImportDialog`:
   * with one workspace a confirmation replacing it; with more than one (decision 108) Cancel,
   * "Replace current workspace" and "Import as new workspace". `onconfirm` carries where it goes.
   */
  import { importConfirm, type PendingImport } from "@/shell-common/dialogs";
  import type { ShellStrings } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import ModalDialog from "./ModalDialog.svelte";

  let {
    pending,
    strings,
    hasDirectory = false,
    oncancel,
    onconfirm,
  }: {
    pending: PendingImport;
    strings: ShellStrings;
    hasDirectory?: boolean;
    oncancel?: () => void;
    onconfirm?: (into: "new" | "current") => void;
  } = $props();
  const wording = $derived(importConfirm(strings, pending));
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const messageId = `${uid}-message`;
</script>

{#if !hasDirectory}
  <ConfirmDialog
    title={wording.title}
    message={wording.message}
    confirmLabel={wording.confirmLabel}
    cancelLabel={strings.cancel}
    oncancel={() => oncancel?.()}
    onconfirm={() => onconfirm?.("current")}
  />
{:else}
  <ModalDialog labelledBy={titleId} describedBy={messageId} ondismiss={() => oncancel?.()}>
    <h2 id={titleId} class="text-lg font-semibold text-foreground">{wording.title}</h2>
    <p id={messageId} class="mt-2 text-sm text-muted-foreground">{wording.message}</p>
    <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
      <button type="button" class={textButton()} onclick={() => oncancel?.()}>
        {strings.cancel}
      </button>
      <button type="button" class={textButton()} onclick={() => onconfirm?.("current")}>
        {strings.importIntoCurrent}
      </button>
      <button type="button" class={textButton("primary")} onclick={() => onconfirm?.("new")}>
        {strings.importIntoNew}
      </button>
    </div>
  </ModalDialog>
{/if}
