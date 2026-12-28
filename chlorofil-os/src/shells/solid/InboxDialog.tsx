/**
 * The inbox (spec 05-shell §5.3), as the React shell's `InboxDialog`: the user's notifications
 * across workspaces, newest first, unread ones marked (`data-unread`); a notification whose card it
 * can open (the inbox's controller, shell-common/inboxController.ts: of this workspace and here, or
 * of another listed one, opened first) opens it and is marked read; with Mark read and Remove; Mark
 * all read, Show older.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import { focusRing, inboxItem, readMark, toastAction, unreadMark } from "@/shell-common/classes";
import { type InboxModel, kindLabel } from "@/shell-common/notifications";
import { localDateTime } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { KeyedFor } from "./dom";
import { useInbox } from "./notices";
import type { SolidShell } from "./shell";
import { ModalDialog } from "./ModalDialog";

export function InboxDialog(props: {
  shell: SolidShell;
  inbox: InboxModel;
  onClose?: () => void;
}): JSX.Element {
  const { shell, inbox } = props;
  const controller = shell.inbox;
  const { strings } = shell.context.config;
  const state = useInbox(inbox);
  const titleId = createUniqueId();
  const readAll = () => {
    if (state().unread > 0) void inbox.markAllRead();
  };
  const openClass = cn("rounded-sm text-left font-medium hover:underline", focusRing);

  return (
    <ModalDialog
      labelledBy={titleId}
      panelClass="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
      onDismiss={() => props.onClose?.()}
    >
      <div class="flex items-center gap-2">
        <h2 id={titleId} class="flex-1 text-lg font-semibold text-foreground">
          {strings.inboxTitle}
        </h2>
        <button
          type="button"
          data-inbox-read-all=""
          aria-disabled={state().unread === 0 ? "true" : undefined}
          class={toastAction}
          on:click={readAll}
        >
          {strings.markAllRead}
        </button>
      </div>
      <ol data-sheet="inbox" class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        <Show when={state().loaded && state().items.length === 0}>
          <li class="text-sm italic text-muted-foreground">{strings.inboxEmpty}</li>
        </Show>
        <KeyedFor each={state().items} by={(n) => n.id}>
          {(n) => (
            <li
              data-notification={n().id}
              data-kind={n().kind}
              data-unread={n().readAt === null ? "" : undefined}
              class={inboxItem}
            >
              <span aria-hidden="true" class={n().readAt === null ? unreadMark : readMark} />
              <div class="min-w-0 flex-1">
                <p class="text-xs text-muted-foreground">
                  {localDateTime(n().createdAt)} · {n().actor?.name ?? kindLabel(strings, n().kind)}
                </p>
                <Show when={controller.opens(n())} fallback={<p class="font-medium">{n().text}</p>}>
                  <button
                    type="button"
                    data-notification-open=""
                    class={openClass}
                    on:click={() => controller.openCard(n())}
                  >
                    {n().text}
                  </button>
                </Show>
              </div>
              <Show when={n().readAt === null}>
                <button
                  type="button"
                  data-notification-read=""
                  class={toastAction}
                  on:click={() => void inbox.markRead([n().id])}
                >
                  {strings.markRead}
                </button>
              </Show>
              <button
                type="button"
                data-notification-remove=""
                class={toastAction}
                on:click={() => void inbox.remove(n().id)}
              >
                {strings.removeNotification}
              </button>
            </li>
          )}
        </KeyedFor>
      </ol>
      <div class="flex justify-end gap-2">
        <Show when={state().next}>
          <button type="button" class={textButton()} on:click={() => void inbox.more()}>
            {strings.inboxMore}
          </button>
        </Show>
        <button type="button" class={textButton()} on:click={() => props.onClose?.()}>
          {strings.close}
        </button>
      </div>
    </ModalDialog>
  );
}
