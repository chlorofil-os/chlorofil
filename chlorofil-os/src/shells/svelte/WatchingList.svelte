<script lang="ts">
  /**
   * The "Watching" list of the Notifications settings (`data-section="watching"`), as the React
   * shell's `Watching`: each watched card by its title here (else `watchingCardGone`), marked
   * "and subtree" and "No access" (`data-watch`, `data-watch-subtree`, `data-watch-inaccessible`),
   * with Stop watching (`data-watch-stop`), after which focus goes to the list's heading.
   */
  import type { NotificationsApi } from "@/core/browser/services";
  import { toastAction } from "@/shell-common/classes";
  import { onMount } from "svelte";
  import { controllerStart, controllerState } from "@/bindings/svelte";
  import { createWatchingController } from "@/shell-common/notificationSettingsController";
  import type { SvelteShell } from "./shell";

  let { shell, api }: { shell: SvelteShell; api: NotificationsApi } = $props();
  const { strings } = shell.context.config;
  const watching = createWatchingController(shell.context, api);
  onMount(() => controllerStart(watching));
  const rows = controllerState(watching);
  let heading: HTMLHeadingElement | undefined = $state();
  const stopWatching = (cardId: string) =>
    void watching.stopWatching(cardId).then(() => heading?.focus());
</script>

<section aria-label={strings.watchingHeading} data-section="watching">
  <h3
    bind:this={heading}
    tabindex="-1"
    class="text-sm font-semibold text-foreground focus:outline-none"
  >
    {strings.watchingHeading}
  </h3>
  {#if rows.current.length === 0}
    <p class="mt-2 text-sm text-muted-foreground">{strings.watchingEmpty}</p>
  {:else}
    <ul class="mt-2 flex flex-col gap-1">
      {#each rows.current as row (row.id)}
        <li
          aria-label={row.title}
          data-watch={row.cardId}
          data-watch-subtree={row.subtree ? "" : undefined}
          data-watch-inaccessible={row.inaccessible ? "" : undefined}
          class="flex items-center gap-2 py-1"
        >
          <span class="min-w-0 flex-1 truncate text-sm text-foreground">
            {row.title}
            {#if row.subtree}
              <span class="ml-2 text-xs text-muted-foreground">{strings.watchingSubtree}</span>
            {/if}
            {#if row.inaccessible}
              <span class="ml-2 text-xs text-destructive">{strings.watchingInaccessible}</span>
            {/if}
          </span>
          <button
            type="button"
            data-watch-stop=""
            class={toastAction}
            onclick={() => stopWatching(row.cardId)}
          >
            {strings.unwatch}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>
