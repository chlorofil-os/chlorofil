<script lang="ts">
  /**
   * The conflict dialog (spec 06-persistence-sync §7), as the React shell's `ConflictDialog`, what
   * the dialog queue's `conflicts` slot opens ("N conflicts" in the workspace menu and the top
   * bar): per card its title, the fields changed on both sides, "Keep mine" (the local values
   * replace the server's) and "Keep theirs" (the server's stay). Closing keeps theirs for every
   * card still listed; it calls `onclose` itself once the list is empty (banners.svelte.ts
   * `useConflicts`).
   */
  import { fill } from "@/shell-common/strings";
  import { useConflicts } from "./banners.svelte";
  import { textButton } from "@/shell-common/dialogParts";
  import type { SvelteShell } from "./shell";
  import ModalDialog from "./ModalDialog.svelte";

  let { shell, onclose }: { shell: SvelteShell; onclose?: () => void } = $props();
  const { strings } = shell.context.config;
  const state = useConflicts(shell, () => onclose?.());
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const bodyId = `${uid}-body`;
</script>

{#if state.conflicts.length > 0}
  <ModalDialog labelledBy={titleId} describedBy={bodyId} ondismiss={state.dismiss}>
    <h2 id={titleId} class="text-lg font-semibold text-foreground">{strings.conflictTitle}</h2>
    <p id={bodyId} class="mt-2 text-sm text-muted-foreground">{strings.conflictBody}</p>
    <ul class="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
      {#each state.conflicts as conflict (conflict.id)}
        <li aria-label={conflict.title} class="flex items-center gap-3 rounded-md border border-border p-3">
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm font-medium text-foreground">{conflict.title}</div>
            <div class="truncate text-xs text-muted-foreground">
              {fill(strings.conflictFields, { fields: conflict.fields.join(", ") })}
            </div>
          </div>
          <button type="button" class={textButton()} onclick={() => state.keep(conflict.id, "mine")}>
            {strings.keepMine}
          </button>
          <button
            type="button"
            class={textButton("primary")}
            onclick={() => state.keep(conflict.id, "theirs")}
          >
            {strings.keepTheirs}
          </button>
        </li>
      {/each}
    </ul>
    <div class="mt-6 flex justify-end">
      <button type="button" class={textButton()} onclick={state.dismiss}>{strings.close}</button>
    </div>
  </ModalDialog>
{/if}
