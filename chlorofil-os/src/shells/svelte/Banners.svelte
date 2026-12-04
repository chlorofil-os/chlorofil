<script lang="ts">
  /**
   * The storage banner and the page-hold indicator (spec 06-persistence-sync §1.1, 05-shell §1.5,
   * §10), as the React shell's `SaveFailureBanner` and `PageHoldBanner`: "Not saved"
   * (`role="alert"`, the backend's Problem title, Sign in after a 401) while the status is `error`,
   * else (`role="status"`) the failed cache write (decision 268) or the size warning while the
   * workspace is over 4MB; then, while the mount's page holds have any, the newest hold's reason
   * (and how many more) as a polite status strip (`data-page-hold`). Neither is dismissable. Under
   * the stage card's title bar in layout `cards`, in the top bar in `classic`.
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
