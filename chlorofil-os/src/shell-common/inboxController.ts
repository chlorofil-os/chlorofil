/**
 * The notification inbox's controller (spec 05-shell §5, decisions 222, 229), for
 * every shell: while the backend offers notifications, the inbox (shell-common/notifications.ts
 * `createInbox`) follows the user's stream, each new server notification enters the toast stack
 * (`postServerNotice`) and `ui.inbox.open` and `ui.notifications.open` open their sheets; while
 * started, a notification click in the service worker focuses its card. What the backend offers is
 * read on every start and `recheck` (the capabilities arrived after load, another workspace became
 * active): the same API keeps its inbox, another one gets a new one, none turns it all off. The
 * inbox sheet's rules are here too: which notification opens its card, and opening it (marked read,
 * the sheet closed, its workspace opened first when it is another listed one).
 */
import { selectNode, type WorkspacesHandle } from "@/core";
import type { NotificationsApi } from "@/core/browser/services";
import type { ServerNotification } from "@/core/notifications";
import { type Controller, createController, type ShellContext, type Stop } from "./controller";
import type { DialogController } from "./dialogController";
import { createInbox, type InboxModel, postServerNotice } from "./notifications";
import { registerInboxTools } from "./tools/noticeTools";
import { focusIn } from "./workspaces";

/** The notifications a mount offers: the backend's API and the workspace its services are of. */
export interface InboxSource {
  readonly notifications: NotificationsApi;
  readonly workspaceId: string;
}

/** A notification click in the service worker (core/browser/push.ts `onNotificationOpen`). */
export type NotificationClicks = (
  listener: (target: { readonly cardId?: string; readonly workspaceId?: string }) => void,
) => Stop;

export interface InboxOptions {
  /** The mount's notification source, read on every start and `recheck`; absent without. */
  readonly source: () => InboxSource | null | undefined;
  /** The workspace whose cards are on the stage. */
  readonly workspaceId: () => string | undefined;
  /** More than one workspace; null with one. */
  readonly workspaces: WorkspacesHandle | null;
  /** The sheets (shell-common/dialogController.ts). */
  readonly dialogs: Pick<DialogController, "showSheet" | "close">;
  /** Notification clicks to follow while started; absent: none. */
  readonly clicks?: NotificationClicks;
  /** After a notification from the inbox focused its card. */
  readonly afterOpen?: () => void;
}

export interface InboxSnapshot {
  /** The notifications API while the backend offers it; null otherwise. */
  readonly api: NotificationsApi | null;
  /** The inbox over `api`: the bell and the sheet render it; null without. */
  readonly model: InboxModel | null;
}

export interface InboxController extends Controller<InboxSnapshot> {
  /** Reads what the mount offers again and turns the inbox on, over another API, or off. */
  readonly recheck: () => void;
  /** Whether notification `n` opens its card from the inbox. */
  readonly opens: (n: ServerNotification) => boolean;
  /** Opens notification `n`'s card: marks it read, closes the sheet, focuses the card. */
  readonly openCard: (n: ServerNotification) => void;
}

const OFF: InboxSnapshot = { api: null, model: null };

export function createInboxController(shell: ShellContext, options: InboxOptions): InboxController {
  const { store, registry } = shell;
  const { dialogs, workspaces } = options;
  let running: { readonly api: NotificationsApi; readonly stop: Stop } | null = null;
  let started = false;

  /** The API on offer now; null when the backend does not offer notifications. */
  const offered = (): InboxSource | null => {
    const source = options.source();
    return source?.notifications.available() ? source : null;
  };

  const { controller, state } = createController<InboxSnapshot>(OFF, () => {
    started = true;
    recheck();
    const offClicks = options.clicks?.(
      (target) => void focusIn(registry, workspaces, target, options.workspaceId()),
    );
    return () => {
      offClicks?.();
      started = false;
      turnOff();
    };
  });

  function turnOff(): void {
    const was = running;
    running = null;
    was?.stop();
    state.set(OFF);
  }

  function recheck(): void {
    if (!started) return;
    const source = offered();
    if (running?.api === source?.notifications) return;
    turnOff();
    if (!source) return;
    const api = source.notifications;
    const model = createInbox(api, (n) => postServerNotice(registry, store, source.workspaceId, n));
    const stops: Stop[] = [
      model.connect(),
      registerInboxTools(registry, {
        openInbox: () => dialogs.showSheet("inbox"),
        openSettings: () => dialogs.showSheet("notifications"),
      }),
    ];
    running = {
      api,
      stop: () => {
        for (const stop of stops.reverse()) stop();
      },
    };
    state.set({ api, model });
  }

  return {
    ...controller,
    recheck,
    opens: (n) => {
      if (!n.cardId) return false;
      return n.workspaceId === options.workspaceId()
        ? !!selectNode(store.getState().tree, n.cardId)
        : n.workspaceId !== undefined && !!workspaces?.known(n.workspaceId);
    },
    openCard: (n) => {
      const model = state.get().model;
      if (!n.cardId) return;
      if (n.readAt === null) void model?.markRead([n.id]);
      dialogs.close("sheet", "inbox");
      void focusIn(registry, workspaces, n, options.workspaceId()).then(() =>
        options.afterOpen?.(),
      );
    },
  };
}
