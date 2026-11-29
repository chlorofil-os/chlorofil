<script lang="ts">
  /**
   * The bulk bar (spec 03-views §3.3, 05-shell §4.10), as the React shell's `BulkBar`: a `toolbar`
   * named "Selected cards" (`data-bulk-bar`) with the count (a polite live line) and the bulk
   * items (`data-bulk`, shell-common `bulkItems`), each one registry call with the selection; a
   * refused item is `aria-disabled` with its reason.
   */
  import type { CardId, IconRef, WorkspaceState } from "@/core";
  import { bulkBar, bulkButton } from "@/shell-common/classes";
  import { type BulkItem, bulkItems, selectedText } from "@/shell-common/selection";
  import { toolsCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";

  let {
    shell,
    state,
    ids,
  }: { shell: SvelteShell; state: WorkspaceState; ids: readonly CardId[] } = $props();
  const { registry, config } = shell.context;
  const revision = toolsCurrent(registry);
  const items = $derived.by(() => {
    void revision.current;
    return bulkItems(registry, config.strings, state, ids, {
      openPicker: shell.actions.openPicker,
    });
  });
  const iconOf = (item: BulkItem): IconRef =>
    typeof item.icon === "string" ? { name: item.icon } : item.icon;
  const run = (item: BulkItem) => {
    if (item.disabledReason === null) item.onSelect();
  };
</script>

<div role="toolbar" aria-label={config.strings.bulkActions} data-bulk-bar="" class={bulkBar}>
  <span role="status" aria-live="polite" class="font-medium"
    >{selectedText(config.strings, ids.length)}</span
  >
  {#each items as item (item.key)}
    <button
      type="button"
      data-bulk={item.key}
      aria-disabled={item.disabledReason !== null ? "true" : undefined}
      title={item.disabledReason ?? undefined}
      aria-description={item.disabledReason ?? undefined}
      class={bulkButton}
      onclick={() => run(item)}
    >
      <Icon icon={iconOf(item)} px={14} resolver={shell.iconResolver} />
      {item.label}
    </button>
  {/each}
</div>
