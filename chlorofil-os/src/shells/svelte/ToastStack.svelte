<script lang="ts">
  /**
   * The toast stack (spec 05-shell §5.1), drawn from the toasts' controller
   * (shell-common/toastController.ts) as the React shell's `ToastStack`: the store's notices,
   * newest last, in a polite live region (an `error` toast is `role="alert"`), each with its text,
   * its action (`aria-disabled` while its tool refuses, so an Undo whose change is no longer the
   * newest is off) and Dismiss; hover and focus pause its clear timer. A manual popover that joins
   * the open modal dialog (decision 196), so a toast stays usable over it; its own wrapper keeps
   * the moved stack out of Svelte's sibling bookkeeping.
   */
  import { controllerState } from "@/bindings/svelte";
  import { cn } from "@/lib/cn";
  import { toast as toastClass, toastAction, toastLevel, toastStack } from "@/shell-common/classes";
  import { toastRole } from "@/shell-common/toasts";
  import { toastHolds, useJoinModals } from "./notices.svelte";
  import type { SvelteShell } from "./shell";
  import IconButton from "./IconButton.svelte";

  let { shell }: { shell: SvelteShell } = $props();
  const controller = shell.toasts;
  const { strings } = shell.context.config;
  const snapshot = controllerState(controller);
  let stack: HTMLElement | undefined = $state();
  useJoinModals(() => stack);
</script>

<div class="contents">
  <section
    bind:this={stack}
    popover="manual"
    aria-live="polite"
    aria-label={strings.notifications}
    data-toast-stack=""
    class={toastStack}
  >
    {#each snapshot.current.toasts as item (item.notice.id)}
      <div
        data-chlorofil-toast={item.notice.id}
        data-level={item.notice.level}
        role={toastRole(item.notice.level)}
        class={cn(toastClass, toastLevel[item.notice.level])}
        {...toastHolds(controller, item.notice.id)}
      >
        <p class="min-w-0 flex-1 break-words py-0.5">{item.notice.text}</p>
        {#if item.notice.action}
          <button
            type="button"
            data-toast-action=""
            aria-disabled={item.blocked || undefined}
            class={toastAction}
            onclick={() => controller.run(item.notice.id)}
          >
            {item.notice.action.label}
          </button>
        {/if}
        <IconButton
          icon="x"
          size="xs"
          label={strings.dismissNotice}
          resolver={shell.iconResolver}
          onclick={() => controller.dismiss(item.notice.id)}
        />
      </div>
    {/each}
  </section>
</div>
