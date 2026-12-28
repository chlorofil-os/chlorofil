<script lang="ts">
  /**
   * The Settings dialog (spec 05-shell §4.4), opened by `ui.settings.open` (card menu
   * "Settings"), as the React shell's `CardSettings`: the fixed rows of shell-common/settings.ts
   * (the UUID with a Copy card ID button), the runtime fields form while a schema applies (spec
   * 03-views §3.4), then the type's `views.settings` if it has one. Closes on Escape, the backdrop
   * or Close (focused first); focus returns to where it was. A card that is gone draws nothing.
   */
  import type { CardId } from "@/core";
  import { textButton } from "@/shell-common/dialogParts";
  import { useCardSettings } from "./dialogs.svelte";
  import type { SvelteShell } from "./shell";
  import FieldsForm from "./FieldsForm.svelte";
  import IconButton from "./IconButton.svelte";
  import ModalDialog from "./ModalDialog.svelte";
  import SettingsView from "./SettingsView.svelte";

  let { shell, cardId, onclose }: { shell: SvelteShell; cardId: CardId; onclose?: () => void } =
    $props();
  const { strings } = shell.context.config;
  const settings = useCardSettings(shell, cardId);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  let closeButton: HTMLButtonElement | undefined = $state();
</script>

{#if settings.node}
  {@const node = settings.node}
  <ModalDialog labelledBy={titleId} initialFocus={() => closeButton} ondismiss={() => onclose?.()}>
    <h2 id={titleId} class="text-lg font-semibold text-foreground">{settings.title}</h2>
    {#if settings.rows.length > 0}
      <dl class="mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
        {#each settings.rows as row (row.row)}
          <div class="contents">
            <dt class="text-muted-foreground">{row.label}</dt>
            {#if row.row !== "uuid"}
              <dd class="min-w-0 break-words text-foreground">{row.value}</dd>
            {:else}
              <dd class="flex min-w-0 items-center gap-1">
                <span
                  data-settings-uuid=""
                  class="min-w-0 truncate font-mono text-xs text-foreground"
                  title={node.id}
                >
                  {node.id}
                </span>
                <IconButton
                  size="xs"
                  icon={settings.copied ? "check" : "copy"}
                  label={settings.copied ? strings.idCopied : strings.copyId}
                  resolver={shell.iconResolver}
                  buttonClass="shrink-0"
                  onclick={settings.copyId}
                />
              </dd>
            {/if}
          </div>
        {/each}
      </dl>
    {/if}
    <div class="mt-4 empty:hidden">
      <FieldsForm {shell} cardId={node.id} />
    </div>
    {#if settings.view}
      <SettingsView {shell} cardId={node.id} view={settings.view} />
    {/if}
    <div class="mt-6 flex justify-end">
      <button
        bind:this={closeButton}
        type="button"
        class={textButton()}
        onclick={() => onclose?.()}
      >
        {strings.close}
      </button>
    </div>
  </ModalDialog>
{/if}
