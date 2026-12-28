import { useId, useSyncExternalStore } from "react";
import { Bell } from "lucide-react";
import { useUiCall } from "@/bindings/react";
import { Button, IconButton, Modal } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useShellModel } from "@/state/shellModel";
import {
  bellCount,
  focusRing,
  inboxItem,
  readMark,
  toastAction,
  unreadMark,
} from "@/shell-common/classes";
import type { InboxController } from "@/shell-common/inboxController";
import { type InboxModel, kindLabel } from "@/shell-common/notifications";
import { fill, localDateTime, type ShellStrings } from "@/shell-common/strings";

/** The inbox's state, re-rendered on every change. */
function useInbox(inbox: InboxModel) {
  return useSyncExternalStore(inbox.subscribe, inbox.get);
}

/**
 * The bell in the workspace header: the unread count over it and in its label;
 * it opens the inbox (`ui.inbox.open`).
 */
export function InboxButton({ inbox }: { inbox: InboxModel }) {
  const { strings } = useShellModel().actions.config;
  const call = useUiCall();
  const { unread } = useInbox(inbox);
  const label = unread > 0 ? fill(strings.inboxUnread, { n: unread }) : strings.inboxButton;
  return (
    <span className="relative inline-flex shrink-0">
      <IconButton
        icon={Bell}
        label={label}
        data-inbox-button=""
        onClick={() => void call("ui.inbox.open")}
      />
      {unread > 0 ? (
        <span aria-hidden="true" data-inbox-count={unread} className={bellCount}>
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The inbox: the user's notifications across workspaces, newest first, unread ones marked; a
 * notification whose card it can open (the inbox's controller, shell-common/inboxController.ts:
 * of this workspace and here, or of another listed one, opened first) opens it and is marked
 * read; with Mark read and Remove; Mark all read, Show older.
 */
export function InboxDialog({
  open,
  inbox,
  controller,
  strings,
  onClose,
}: {
  open: boolean;
  inbox: InboxModel;
  controller: InboxController;
  strings: ShellStrings;
  onClose: () => void;
}) {
  const titleId = useId();
  const state = useInbox(inbox);
  return (
    <Modal
      open={open}
      onDismiss={onClose}
      labelledBy={titleId}
      className="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
    >
      <div className="flex items-center gap-2">
        <h2 id={titleId} className="flex-1 text-lg font-semibold text-foreground">
          {strings.inboxTitle}
        </h2>
        <button
          type="button"
          data-inbox-read-all=""
          aria-disabled={state.unread === 0 ? "true" : undefined}
          onClick={() => {
            if (state.unread > 0) void inbox.markAllRead();
          }}
          className={toastAction}
        >
          {strings.markAllRead}
        </button>
      </div>
      <ol data-sheet="inbox" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {state.loaded && state.items.length === 0 ? (
          <li className="text-sm italic text-muted-foreground">{strings.inboxEmpty}</li>
        ) : null}
        {state.items.map((n) => (
          <li
            key={n.id}
            data-notification={n.id}
            data-kind={n.kind}
            data-unread={n.readAt === null ? "" : undefined}
            className={inboxItem}
          >
            <span aria-hidden="true" className={n.readAt === null ? unreadMark : readMark} />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">
                {localDateTime(n.createdAt)} · {n.actor?.name ?? kindLabel(strings, n.kind)}
              </p>
              {controller.opens(n) ? (
                <button
                  type="button"
                  data-notification-open=""
                  onClick={() => controller.openCard(n)}
                  className={cn("rounded-sm text-left font-medium hover:underline", focusRing)}
                >
                  {n.text}
                </button>
              ) : (
                <p className="font-medium">{n.text}</p>
              )}
            </div>
            {n.readAt === null ? (
              <button
                type="button"
                data-notification-read=""
                onClick={() => void inbox.markRead([n.id])}
                className={toastAction}
              >
                {strings.markRead}
              </button>
            ) : null}
            <button
              type="button"
              data-notification-remove=""
              onClick={() => void inbox.remove(n.id)}
              className={toastAction}
            >
              {strings.removeNotification}
            </button>
          </li>
        ))}
      </ol>
      <div className="flex justify-end gap-2">
        {state.next ? <Button onClick={() => void inbox.more()}>{strings.inboxMore}</Button> : null}
        <Button onClick={onClose}>{strings.close}</Button>
      </div>
    </Modal>
  );
}
