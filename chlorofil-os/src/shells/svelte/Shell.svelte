<script lang="ts">
  /**
   * The Svelte shell's root component (decision 222), what `mountChlorofilSvelte`
   * mounts: boots the workspace once (the mount runtime's `boot`), draws the blank desktop surface
   * until it resolves, then `Workspace`; when the boot fails, what went wrong and Try again (a new
   * boot; a failed one is not kept), and the failure goes to `onError` (spec 09-architecture §5).
   */
  import { messageOf } from "@/core";
  import type { Boot } from "@/shell-common/boot";
  import { cn } from "@/lib/cn";
  import {
    bootFailureFrame,
    bootFailurePanel,
    buttonBase,
    buttonVariant,
    shellBooting,
  } from "@/shell-common/classes";
  import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
  import type { SvelteShellOptions } from "./shell";
  import Workspace from "./Workspace.svelte";

  let { boot, options }: { boot: () => Promise<Boot>; options: SvelteShellOptions } = $props();
  let booted: Boot | null = $state.raw(null);
  let failure: string | null = $state(null);
  const words = { ...DEFAULT_SHELL_STRINGS, ...options.strings };
  let attempt = 0;
  const run = () => {
    const mine = (attempt += 1);
    boot().then(
      (loaded) => {
        if (mine === attempt) booted = loaded;
      },
      (error: unknown) => {
        console.error("ChloroFilOS: the workspace could not be loaded.", error);
        if (mine !== attempt) return;
        failure = messageOf(error);
        try {
          options.onError?.(error, { phase: "boot" });
        } catch (hookError) {
          console.error(hookError);
        }
      },
    );
  };
  const retry = () => {
    failure = null;
    run();
  };
  run();
</script>

{#if failure !== null}
  <div class={bootFailureFrame}>
    <div role="alert" class={bootFailurePanel}>
      <h1 class="text-base font-semibold">{words.bootFailed}</h1>
      <p class="mt-2 break-words text-sm text-muted-foreground">{failure}</p>
      <div class="mt-4 flex justify-end">
        <button type="button" class={cn(buttonBase, buttonVariant.primary)} onclick={retry}>
          {words.tryAgain}
        </button>
      </div>
    </div>
  </div>
{:else if booted}
  <Workspace boot={booted} {options} />
{:else}
  <div class={shellBooting}></div>
{/if}
