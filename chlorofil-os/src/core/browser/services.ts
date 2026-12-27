/**
 * The backend's services beyond storage (spec 06-persistence-sync §5.2, decisions 101, 110): the
 * signed-in principal (`GET /me`), the people directory (L4), the activity feed (feature
 * `activity`), card history (feature `history`) and notifications (feature `notifications`: inbox,
 * `/me/stream` resumed from its last event id, scheduled notifications, card watches kept current
 * by the stream's watch events, channels, preferences, Web Push subscriptions), over the HTTP
 * client. Capabilities that arrive after load (the backend was unreachable) are announced through
 * `onCapabilities` and open the user's stream for a listener already waiting. `HttpStorageAdapter`
 * exposes them as `services`. Refusals reject with a `ProblemError` (clients branch on `type`),
 * network failures with fetch's TypeError. Browser module: nothing runs at import time.
 */
import type { UserStreamEvent } from "../contract/events";
import { isPlainObject } from "../jsonSchema";
import type { CardId } from "../model";
import { createStore } from "../store";
import type {
  CardVersion,
  Channel,
  ChannelCreate,
  ChannelPatch,
  Connector,
  Me,
  NotificationBatchResult,
  NotificationCreate,
  NotificationPreferences,
  NotificationReceipt,
  Person,
  PushSubscriptionJson,
  ScheduledNotification,
  ServerActivityEntry,
  ServerNotification,
  Watch,
  WatchState,
  WriteMeta,
} from "../notifications";
import { EMPTY_WATCHES, watchesReducer } from "../notifications";
import { ProblemError } from "../sync/problem";
import { type BlobsApi, createBlobsApi } from "./blobs";
import { type HttpClient, problemOf } from "./httpClient";

/** Who a channel request is for: the caller, or the adapter's workspace (needs `share`). */
export type ChannelTarget = "user" | "workspace";

/** A page of the inbox (`GET /me/notifications`). */
export interface InboxPage {
  readonly items: readonly ServerNotification[];
  readonly next: string | null;
  readonly unread: number;
}

/**
 * An event of the user's stream, or `resync`: what the client holds may be stale, so the inbox is
 * read again (a first connect, or a resume the backend could not replay: `user.reset`). A resumed
 * connect replays what was missed and sends no `resync`.
 */
export type UserEvent =
  | Exclude<UserStreamEvent, { readonly type: "user.reset" }>
  | { readonly type: "resync" };

/**
 * The user's card watches in this workspace (`/me/watches`, plan decision 103): the state as last
 * read, kept current by `put` and `remove` and by the user stream's `watch.changed` /
 * `watch.deleted` of this workspace; read again by `refresh`, on the stream's `resync` and when
 * the settings open.
 */
export interface WatchesApi {
  readonly get: () => WatchState;
  /** Called after every change; returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Reads the list again (every page); failures leave the state as it was. */
  readonly refresh: () => Promise<void>;
  /** Watches `cardId` (`subtree`: and its descendants), or updates `subtree` of its watch. */
  readonly put: (cardId: CardId, subtree: boolean) => Promise<Watch>;
  /** Stops the watch `id` (already gone counts as stopped). */
  readonly remove: (id: string) => Promise<void>;
}

/**
 * Feature `notifications` (spec 06-persistence-sync §5.2): the per-user side and this workspace's
 * notifications.
 */
export interface NotificationsApi {
  readonly available: () => boolean;
  /** The connectors the backend declares (`capabilities.notifications.connectors`). */
  readonly connectors: () => readonly Connector[];
  /** The Web Push application server key; undefined without Web Push. */
  readonly vapidPublicKey: () => string | undefined;
  readonly inbox: (options?: {
    readonly cursor?: string;
    readonly unread?: boolean;
  }) => Promise<InboxPage>;
  /** Marks read by id, or all created at or before `before`; the ids that changed. */
  readonly markRead: (
    which: { readonly ids: readonly string[] } | { readonly before: string },
  ) => Promise<readonly string[]>;
  readonly remove: (id: string) => Promise<void>;
  /** `POST …/notifications` of this workspace: delivered now or scheduled (`deliverAt`, `key`). */
  readonly create: (body: NotificationCreate) => Promise<NotificationReceipt>;
  /**
   * `POST …/notifications/batch` (decision 306): many in one request, one result per item in
   * order.
   */
  readonly createMany: (
    items: readonly NotificationCreate[],
  ) => Promise<readonly NotificationBatchResult[]>;
  /**
   * Cancels the pending one under `key` (only one about `cardId`, when given); false when none
   * (404).
   */
  readonly cancel: (key: string, cardId?: CardId) => Promise<boolean>;
  readonly scheduled: () => Promise<readonly ScheduledNotification[]>;
  readonly channels: (target: ChannelTarget) => Promise<readonly Channel[]>;
  readonly addChannel: (target: ChannelTarget, body: ChannelCreate) => Promise<Channel>;
  readonly updateChannel: (
    target: ChannelTarget,
    id: string,
    patch: ChannelPatch,
  ) => Promise<Channel>;
  readonly removeChannel: (target: ChannelTarget, id: string) => Promise<void>;
  readonly testChannel: (target: ChannelTarget, id: string) => Promise<void>;
  /** Starts an OAuth connector's flow: the URL to send the browser to. */
  readonly connect: (target: ChannelTarget, kind: string, returnUrl: string) => Promise<string>;
  readonly preferences: () => Promise<NotificationPreferences>;
  readonly setPreferences: (prefs: NotificationPreferences) => Promise<NotificationPreferences>;
  readonly addPushSubscription: (subscription: PushSubscriptionJson) => Promise<void>;
  readonly removePushSubscription: (endpoint: string) => Promise<void>;
  readonly watches: WatchesApi;
  /**
   * The user's stream (`GET /me/stream`), open while a listener is subscribed and the backend
   * offers notifications (also once capabilities arrive late): each event, and `resync` after a
   * first connect or a `user.reset`. Reconnects with backoff (1 s → 30 s) after an error, resuming
   * after the last event received (`lastEventId`).
   */
  readonly onEvent: (listener: (event: UserEvent) => void) => () => void;
}

/** A page of a card's history (`GET …/cards/{id}/history`), newest first. */
export interface HistoryPage {
  readonly items: readonly CardVersion[];
  readonly next: string | null;
}

/** What `HttpStorageAdapter.services` offers. */
export interface BackendServices {
  /** The adapter's workspace id. */
  readonly workspaceId: string;
  /** The backend accepts an auth scheme other than `none` (identity, activity, notifications). */
  readonly signedIn: () => boolean;
  /** `GET /me`, once; null without identity or when it fails. */
  readonly me: () => Promise<Me | null>;
  /**
   * The people directory (provision, decision 110): at L4 `GET …/people` (of `cardId`, else the
   * workspace); below L4 with identity the caller alone; without identity none.
   */
  readonly people: (cardId?: CardId) => Promise<readonly Person[]>;
  /** Feature `activity` at L1+ with identity. */
  readonly activityAvailable: () => boolean;
  /** `GET …/activity`, newest first. */
  readonly activity: (limit: number) => Promise<readonly ServerActivityEntry[]>;
  /** Each `activity.appended` the workspace stream delivers. */
  readonly onActivity: (listener: (entry: ServerActivityEntry) => void) => () => void;
  /** Feature `history` at L1+ (spec 06-persistence-sync §11). */
  readonly historyAvailable: () => boolean;
  /** `GET …/cards/{id}/history`: one page, newest first. */
  readonly history: (
    cardId: CardId,
    options: { readonly subtree: boolean; readonly limit: number; readonly cursor?: string },
  ) => Promise<HistoryPage>;
  /** The transport's side: one `activity.appended` event's data (JSON). */
  readonly receiveActivity: (raw: string) => void;
  /** A tool call wrote `cardIds`: their next push mutations carry `meta` (activity). */
  readonly noteWrite: (cardIds: readonly CardId[], meta: WriteMeta) => void;
  /** The `meta` of the last tool call that wrote `id`, for its push mutation. */
  readonly metaFor: (id: CardId) => WriteMeta | undefined;
  /**
   * For a document save (`PUT …/document`): takes the tool calls noted since the last take; `meta`
   * when they were exactly one, else undefined. `restore` puts them back (the save did not land).
   */
  readonly takeSaveMeta: () => { readonly meta?: WriteMeta; readonly restore: () => void };
  /** Counts the capability fetches that changed something (core/browser/httpClient.ts). */
  readonly capsVersion: () => number;
  /** Called when the capabilities changed (e.g. arrived after a load while unreachable). */
  readonly onCapabilities: (listener: () => void) => () => void;
  readonly notifications: NotificationsApi;
  /** Level L5 (spec 06-persistence-sync §10): the workspace's blob store. */
  readonly blobs: BlobsApi;
}

/** Cards whose write meta is remembered at most (oldest forgotten first). */
const MAX_META = 500;
const BACKOFF_MIN_MS = 1000;
const BACKOFF_MAX_MS = 30_000;
const USER_EVENTS = [
  "notification.created",
  "notification.read",
  "notification.deleted",
  "watch.changed",
  "watch.deleted",
  "user.reset",
  "directory.changed",
  "membership.changed",
];
/** Pages of watches read at most per refresh. */
const MAX_WATCH_PAGES = 20;

/** The services of `client` (its workspace for workspace-scoped requests). */
export function createBackendServices(client: HttpClient): BackendServices {
  const { wsPath } = client;
  const caps = () => client.caps();
  const signedIn = () => caps()?.auth.some((scheme) => scheme.type !== "none") ?? false;
  const levels = () => caps()?.levels ?? [];
  const json = async <T>(res: Response): Promise<T> => {
    if (!res.ok) throw new ProblemError(await problemOf(res));
    return (await res.json()) as T;
  };
  const done = async (res: Response): Promise<void> => {
    if (!res.ok) throw new ProblemError(await problemOf(res));
    void res.body?.cancel();
  };
  const get = async <T>(path: string) => json<T>(await client.request("GET", path));
  const send = async <T>(method: "POST" | "PUT" | "PATCH", path: string, body?: unknown) =>
    json<T>(await client.request(method, path, body === undefined ? {} : { body }));
  const channelBase = (target: ChannelTarget) =>
    target === "user" ? "/me/notification-channels" : `${wsPath}/notification-channels`;

  let meCache: Promise<Me | null> | null = null;
  const me = () => {
    if (!signedIn()) return Promise.resolve(null);
    meCache ??= get<Me>("/me").catch(() => {
      meCache = null;
      return null;
    });
    return meCache;
  };

  const activityListeners = new Set<(entry: ServerActivityEntry) => void>();
  const metas = new Map<CardId, WriteMeta>();
  const unsaved = new Map<string, WriteMeta>();

  const userListeners = new Set<(event: UserEvent) => void>();
  let closeStream: (() => void) | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let backoff = BACKOFF_MIN_MS;
  let lastEventId: string | null = null;
  const watchStore = createStore(watchesReducer, EMPTY_WATCHES);
  const readWatches = async () => {
    const items: Watch[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < MAX_WATCH_PAGES; i += 1) {
      const query = new URLSearchParams({ workspace: client.config.workspaceId, limit: "200" });
      if (cursor) query.set("cursor", cursor);
      const page = await get<{ items?: Watch[]; next?: string | null }>(
        `/me/watches?${query.toString()}`,
      );
      items.push(...(page.items ?? []));
      cursor = page.next ?? null;
      if (!cursor) break;
    }
    watchStore.dispatch({ type: "list", items });
  };
  const refreshWatches = () =>
    readWatches().catch((error: unknown) => {
      console.warn("ChloroFilOS: watches not read.", error);
    });
  const watches: WatchesApi = {
    get: watchStore.getState,
    subscribe: (listener) => watchStore.subscribe(() => listener()),
    refresh: refreshWatches,
    async put(cardId, subtree) {
      const body = { workspaceId: client.config.workspaceId, cardId, subtree };
      const watch = await send<Watch>("POST", "/me/watches", body);
      watchStore.dispatch({ type: "put", watch });
      return watch;
    },
    async remove(id) {
      const res = await client.request("DELETE", `/me/watches/${encodeURIComponent(id)}`);
      if (res.status !== 404) await done(res);
      else void res.body?.cancel();
      watchStore.dispatch({ type: "removed", id });
    },
  };
  const here = (workspaceId: string) => workspaceId === client.config.workspaceId;
  const emit = (event: UserEvent) => {
    if (event.type === "resync") void refreshWatches();
    if (event.type === "watch.changed" && here(event.data.workspaceId)) {
      watchStore.dispatch({ type: "put", watch: event.data });
    }
    if (event.type === "watch.deleted" && here(event.data.workspaceId)) {
      watchStore.dispatch({ type: "removed", id: event.data.id });
    }
    for (const listener of [...userListeners]) listener(event);
  };
  const openUserStream = async () => {
    const mine = generation;
    const resume = lastEventId;
    const query = new URLSearchParams();
    if (resume) query.set("lastEventId", resume);
    const token = await client.config.getToken?.();
    if (token) {
      const ticket = await send<{ ticket?: unknown }>("POST", "/me/stream-ticket");
      if (typeof ticket.ticket === "string") query.set("ticket", ticket.ticket);
    }
    if (mine !== generation || userListeners.size === 0) return;
    const source = new EventSource(`${client.base}/me/stream?${query.toString()}`, {
      withCredentials: client.config.credentials === "include",
    });
    let live = true;
    closeStream = () => {
      live = false;
      source.close();
    };
    source.onopen = () => {
      backoff = BACKOFF_MIN_MS;
      if (!resume) emit({ type: "resync" });
    };
    const onEvent = (event: Event) => {
      const message = event as MessageEvent<string>;
      if (message.lastEventId) lastEventId = message.lastEventId;
      let parsed: unknown;
      try {
        parsed = JSON.parse(message.data);
      } catch {
        return;
      }
      if (!isPlainObject(parsed) || typeof parsed["type"] !== "string") return;
      const typed = parsed as unknown as UserStreamEvent;
      emit(typed.type === "user.reset" ? { type: "resync" } : typed);
    };
    for (const type of USER_EVENTS) source.addEventListener(type, onEvent);
    source.onerror = () => {
      if (!live) return;
      closeStream?.();
      closeStream = null;
      scheduleRetry();
    };
  };
  /**
   * Opens the stream, again later when that fails; not once the listeners it was for have left, as
   * new ones open their own.
   */
  const openOrRetry = () => {
    const mine = generation;
    openUserStream().catch(() => {
      if (mine === generation) scheduleRetry();
    });
  };
  const scheduleRetry = () => {
    if (userListeners.size === 0) return;
    const mine = generation;
    const wait = backoff * (0.8 + Math.random() * 0.4);
    backoff = Math.min(BACKOFF_MAX_MS, backoff * 2);
    retry = setTimeout(() => {
      retry = undefined;
      if (mine === generation) openOrRetry();
    }, wait);
  };

  const notificationsAvailable = () => signedIn() && caps()?.features?.notifications === true;
  let streaming = false;
  const startUserStream = () => {
    streaming = true;
    backoff = BACKOFF_MIN_MS;
    openOrRetry();
  };
  client.onCapabilities(() => {
    if (userListeners.size > 0 && !streaming && notificationsAvailable()) startUserStream();
  });

  const notifications: NotificationsApi = {
    available: notificationsAvailable,
    connectors: () => (notificationsAvailable() ? (caps()?.notifications?.connectors ?? []) : []),
    vapidPublicKey: () =>
      notificationsAvailable() ? caps()?.notifications?.webPush?.vapidPublicKey : undefined,
    async inbox({ cursor, unread } = {}) {
      const query = new URLSearchParams({ limit: "50" });
      if (cursor) query.set("cursor", cursor);
      if (unread) query.set("unread", "true");
      const body = await get<{
        items?: ServerNotification[];
        next?: string | null;
        unread?: number;
      }>(`/me/notifications?${query.toString()}`);
      return { items: body.items ?? [], next: body.next ?? null, unread: body.unread ?? 0 };
    },
    async markRead(which) {
      const body = await send<{ ids?: string[] }>("POST", "/me/notifications/read", which);
      return body.ids ?? [];
    },
    remove: async (id) =>
      done(await client.request("DELETE", `/me/notifications/${encodeURIComponent(id)}`)),
    create: (body) => send<NotificationReceipt>("POST", `${wsPath}/notifications`, body),
    createMany: async (items) =>
      (
        await send<{ results?: NotificationBatchResult[] }>(
          "POST",
          `${wsPath}/notifications/batch`,
          { items },
        )
      ).results ?? [],
    async cancel(key, cardId) {
      const query = cardId ? `?cardId=${encodeURIComponent(cardId)}` : "";
      const path = `${wsPath}/notifications/scheduled/${encodeURIComponent(key)}${query}`;
      const res = await client.request("DELETE", path);
      if (res.status === 404) return false;
      await done(res);
      return true;
    },
    scheduled: async () =>
      (await get<{ items?: ScheduledNotification[] }>(`${wsPath}/notifications/scheduled`)).items ??
      [],
    channels: async (target) => (await get<{ items?: Channel[] }>(channelBase(target))).items ?? [],
    addChannel: (target, body) => send<Channel>("POST", channelBase(target), body),
    updateChannel: (target, id, patch) =>
      send<Channel>("PATCH", `${channelBase(target)}/${encodeURIComponent(id)}`, patch),
    removeChannel: async (target, id) =>
      done(await client.request("DELETE", `${channelBase(target)}/${encodeURIComponent(id)}`)),
    testChannel: async (target, id) =>
      done(await client.request("POST", `${channelBase(target)}/${encodeURIComponent(id)}/test`)),
    async connect(target, kind, returnUrl) {
      const path = `${channelBase(target)}/connect/${encodeURIComponent(kind)}`;
      const body = await send<{ redirectUrl?: unknown }>("POST", path, { returnUrl });
      if (typeof body.redirectUrl !== "string") {
        throw new ProblemError({ type: "about:blank", title: "No redirect URL", status: 502 });
      }
      return body.redirectUrl;
    },
    preferences: () => get<NotificationPreferences>("/me/notification-preferences"),
    setPreferences: (prefs) =>
      send<NotificationPreferences>("PUT", "/me/notification-preferences", prefs),
    addPushSubscription: async (subscription) => {
      await send<unknown>("POST", "/me/push-subscriptions", subscription);
    },
    removePushSubscription: async (endpoint) =>
      done(
        await client.request(
          "DELETE",
          `/me/push-subscriptions?endpoint=${encodeURIComponent(endpoint)}`,
        ),
      ),
    watches,
    onEvent(listener) {
      userListeners.add(listener);
      if (userListeners.size === 1 && notificationsAvailable()) startUserStream();
      return () => {
        userListeners.delete(listener);
        if (userListeners.size > 0) return;
        generation += 1;
        streaming = false;
        clearTimeout(retry);
        retry = undefined;
        closeStream?.();
        closeStream = null;
        lastEventId = null;
      };
    },
  };

  return {
    workspaceId: client.config.workspaceId,
    signedIn,
    me,
    async people(cardId) {
      if (!signedIn()) return [];
      if (levels().includes("L4")) {
        const query = cardId ? `?cardId=${encodeURIComponent(cardId)}` : "";
        return (await get<{ items?: Person[] }>(`${wsPath}/people${query}`)).items ?? [];
      }
      const self = await me();
      return self
        ? [
            {
              id: self.id,
              name: self.name,
              ...(self.avatarUrl ? { avatarUrl: self.avatarUrl } : {}),
            },
          ]
        : [];
    },
    activityAvailable: () =>
      signedIn() && levels().includes("L1") && caps()?.features?.activity === true,
    activity: async (limit) =>
      (
        await get<{ items?: ServerActivityEntry[] }>(
          `${wsPath}/activity?limit=${String(Math.max(1, Math.min(200, limit)))}`,
        )
      ).items ?? [],
    historyAvailable: () => levels().includes("L1") && caps()?.features?.history === true,
    async history(cardId, { subtree, limit, cursor }) {
      const query = new URLSearchParams({ subtree: String(subtree), limit: String(limit) });
      if (cursor) query.set("cursor", cursor);
      const page = await get<{ items?: CardVersion[]; next?: string | null }>(
        `${wsPath}/cards/${encodeURIComponent(cardId)}/history?${query.toString()}`,
      );
      return { items: page.items ?? [], next: page.next ?? null };
    },
    onActivity(listener) {
      activityListeners.add(listener);
      return () => activityListeners.delete(listener);
    },
    receiveActivity(raw) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }
      const data = isPlainObject(parsed) ? parsed["data"] : undefined;
      if (!isPlainObject(data) || typeof data["id"] !== "string") return;
      for (const listener of [...activityListeners]) {
        listener(data as unknown as ServerActivityEntry);
      }
    },
    noteWrite(cardIds, meta) {
      for (const id of cardIds) {
        metas.delete(id);
        metas.set(id, meta);
      }
      for (const id of metas.keys()) {
        if (metas.size <= MAX_META) break;
        metas.delete(id);
      }
      if (cardIds.length > 0) unsaved.set(meta.auditId ?? meta.tool, meta);
      for (const key of unsaved.keys()) {
        if (unsaved.size <= MAX_META) break;
        unsaved.delete(key);
      }
    },
    metaFor: (id) => metas.get(id),
    takeSaveMeta() {
      const taken = [...unsaved.entries()];
      unsaved.clear();
      const only = taken.length === 1 ? taken[0]?.[1] : undefined;
      return {
        ...(only ? { meta: only } : {}),
        restore() {
          const later = [...unsaved.entries()];
          unsaved.clear();
          for (const [key, meta] of [...taken, ...later]) unsaved.set(key, meta);
        },
      };
    },
    capsVersion: client.capsVersion,
    onCapabilities: client.onCapabilities,
    notifications,
    blobs: createBlobsApi(client),
  };
}
