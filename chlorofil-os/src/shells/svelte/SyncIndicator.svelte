<script lang="ts">
  /**
   * The save status in the `classic` top bar; with conflicts it is a button that opens their
   * dialog.
   */
  import { cn } from "@/lib/cn";
  import { focusRing, hoverSurface, syncStatusLine } from "@/shell-common/classes";
  import type { SvelteShell } from "./shell";
  import { useSyncStatus } from "./workspaceMenu.svelte";
  import Icon from "./Icon.svelte";

  let { shell }: { shell: SvelteShell } = $props();
  const status = useSyncStatus(shell);
  const sync = $derived(status.current);
  const line = cn(syncStatusLine, "shrink-0 gap-1.5");
</script>

{#if sync.status.state === "conflict"}
  <button
    type="button"
    class={cn(line, "rounded-sm px-1.5 py-1", hoverSurface, focusRing)}
    onclick={() => shell.dialogs.showConflicts()}
  >
    <Icon
      icon={sync.icon}
      px={14}
      iconClass="shrink-0 text-primary"
      resolver={shell.iconResolver}
    />{sync.text}
  </button>
{:else}
  <div class={line}>
    <Icon
      icon={sync.icon}
      px={14}
      iconClass={cn("shrink-0", sync.alert && "text-primary")}
      resolver={shell.iconResolver}
    />{sync.text}
  </div>
{/if}
