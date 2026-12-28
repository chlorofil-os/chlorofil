<script lang="ts">
  /**
   * The inbox (spec 05-shell §5.3), as the React shell's `InboxDialog`: the user's notifications
   * across workspaces, newest first, unread ones marked (`data-unread`); a notification whose card
   * it can open (the inbox's controller, shell-common/inboxController.ts: of this workspace and
   * here, or of another listed one, opened first) opens it and is marked read; with Mark read and
   * Remove; Mark all read, Show older.
   */
  import { cn } from "@/lib/cn";
  import { focusRing, inboxItem, readMark, toastAction, unreadMark } from "@/shell-common/classes";
  import { type InboxModel, kindLabel } from "@/shell-common/notifications";
  import { localDateTime } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { useInbox } from "./notices.svelte";
  import type { SvelteShell } from "./shell";
  import ModalDialog from "./ModalDialog.svelte";

  let {
    shell,
    inbox,
    onclose,
  }: { shell: SvelteShell; inbox: InboxModel; onclose?: () => void } = $props();
  const controller = shell.inbox;
  const { strings } = shell.context.config;
  const inboxState = useInbox(inbox);
  const state = $derived(inboxState.current);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const readAll = () => {
    if (state.unread > 0) void inbox.markAllRead();
  };
  const openClass = cn("rounded-sm text-left font-medium hover:underline", focusRing);
</script>

<ModalDialog
  labelledBy={titleId}
  panelClass="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
  ondismiss={() => onclose?.()}
>
  <div class="flex items-center gap-2">
    <h2 id={titleId} class="flex-1 text-lg font-semibold text-foreground">{strings.inboxTitle}</h2>
    <button
      type="button"
      data-inbox-read-all=""
      aria-disabled={state.unread === 0 ? "true" : undefined}
      class={toastAction}
      onclick={readAll}
    >
      {strings.markAllRead}
    </button>
  </div>
  <ol data-sheet="inbox" class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
    {#if state.loaded && state.items.length === 0}
      <li class="text-sm italic text-muted-foreground">{strings.inboxEmpty}</li>
    {/if}
    {#each state.items as n (n.id)}
      <li
        data-notification={n.id}
        data-kind={n.kind}
        data-unread={n.readAt === null ? "" : undefined}
        class={inboxItem}
      >
        <span aria-hidden="true" class={n.readAt === null ? unreadMark : readMark}></span>
        <div class="min-w-0 flex-1">
          <p class="text-xs text-muted-foreground">
            {localDateTime(n.createdAt)} · {n.actor?.name ?? kindLabel(strings, n.kind)}
          </p>
          {#if controller.opens(n)}
            <button
              type="button"
              data-notification-open=""
              class={openClass}
              onclick={() => controller.openCard(n)}
            >
              {n.text}
            </button>
          {:else}
            <p class="font-medium">{n.text}</p>
          {/if}
        </div>
        {#if n.readAt === null}
          <button
            type="button"
            data-notification-read=""
            class={toastAction}
            onclick={() => inbox.markRead([n.id])}
          >
            {strings.markRead}
          </button>
        {/if}
        <button
          type="button"
          data-notification-remove=""
          class={toastAction}
          onclick={() => inbox.remove(n.id)}
        >
          {strings.removeNotification}
        </button>
      </li>
    {/each}
  </ol>
  <div class="flex justify-end gap-2">
    {#if state.next}
      <button type="button" class={textButton()} onclick={() => inbox.more()}>
        {strings.inboxMore}
      </button>
    {/if}
    <button type="button" class={textButton()} onclick={() => onclose?.()}>{strings.close}</button>
  </div>
</ModalDialog>
