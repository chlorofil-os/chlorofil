<script lang="ts">
  /**
   * The storage banner (a failed save, else a failed cache write or the size warning) and the
   * page-hold strip (spec 05-shell §1.5, §10). Neither is dismissable.
   */
  import { pageHoldBanner, saveFailureBanner, sizeWarningBanner } from "@/shell-common/classes";
  import { usePageHoldText, useStorageBanner } from "./banners.svelte";
  import type { SvelteShell } from "./shell";

  let { shell }: { shell: SvelteShell } = $props();
  const { strings } = shell.context.config;
  const storage = useStorageBanner(shell);
  const held = usePageHoldText(shell);
  const banner = $derived(storage.current);
</script>

{#if banner && banner.kind !== "error"}
  <div role="status" class={sizeWarningBanner}>{banner.text}</div>
{:else if banner}
  <div role="alert" class={saveFailureBanner}>
    {banner.text}{#if banner.loginUrl}{" "}<a
        href={banner.loginUrl}
        class="underline underline-offset-2">{strings.signIn}</a
      >{/if}
  </div>
{/if}
{#if held.current}
  <div role="status" data-page-hold="" class={pageHoldBanner}>{held.current}</div>
{/if}
