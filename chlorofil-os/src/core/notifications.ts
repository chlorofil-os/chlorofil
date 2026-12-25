/**
 * Notifications and activity on the client (decisions 101, 103, 110): the contract's
 * shapes under client names, the inbox state and its reducer (the per-user stream's events and
 * pages of `GET /me/notifications`), the card watches of a workspace and their reducer, and the
 * preferences matrix (kind × channel, `*` the default kind). Pure: no I/O, no framework;
 * core/browser/services.ts does the requests.
 */
import type { components } from "./contract/openapi";

type Schemas = components["schemas"];
export type Me = Schemas["Me"];
export type Person = Schemas["Person"];
export type ServerActivityEntry = Schemas["ActivityEntry"];
/** One version of a card (feature `history`, spec 06-persistence-sync §11). */
export type CardVersion = Schemas["CardVersion"];
export type WriteMeta = Schemas["WriteMeta"];
export type ServerNotification = Schemas["Notification"];
export type NotificationCreate = Schemas["NotificationCreate"];
export type NotificationReceipt = Schemas["NotificationReceipt"];
/** One item's outcome in a batch (decision 306): its receipt or its RFC 9457 problem. */
export type NotificationBatchResult = Schemas["NotificationBatchResult"];
export type ScheduledNotification = Schemas["ScheduledNotification"];
export type Connector = Schemas["Connector"];
export type Channel = Schemas["Channel"];
export type ChannelCreate = Schemas["ChannelCreate"];
export type ChannelPatch = Schemas["ChannelPatch"];
export type NotificationPreferences = Schemas["NotificationPreferences"];
export type PreferenceState = Schemas["PreferenceState"];
export type PushSubscriptionJson = Schemas["PushSubscription"];
export type Watch = Schemas["Watch"];

/**
 * Kinds the backend itself sends (spec 06-persistence-sync §5.2); every other kind is an
 * application's.
 */
export const SERVER_KINDS = [
  "share.granted",
  "link.redeemed",
  "sync.conflict",
  "sync.rejected",
  "card.changed",
  "card.deleted",
];

/** The matrix row that holds the default of every kind not listed. */
export const ANY_KIND = "*";

/** The built-in channels of the matrix: the inbox and every Web Push subscription. */
export const IN_APP_CHANNEL = "inApp";
export const WEB_PUSH_CHANNEL = "webPush";

export const DEFAULT_PREFERENCES: NotificationPreferences = { matrix: {}, digest: "instant" };

/** The inbox as far as this client has read it. */
export interface InboxState {
  /** Newest first. */
  readonly items: readonly ServerNotification[];
  /** The backend's unread count, kept up to date by the stream's events. */
  readonly unread: number;
  /** Cursor of the next (older) page; null on the last. */
  readonly next: string | null;
  /** A first page arrived. */
  readonly loaded: boolean;
}

export const EMPTY_INBOX: InboxState = { items: [], unread: 0, next: null, loaded: false };

/** What changes the inbox: a page (first or `more`), and the per-user stream's events. */
export type InboxEvent =
  | {
      readonly type: "page";
      readonly items: readonly ServerNotification[];
      readonly unread: number;
      readonly next: string | null;
      readonly more?: boolean;
    }
  | { readonly type: "created"; readonly notification: ServerNotification }
  | { readonly type: "read"; readonly ids: readonly string[]; readonly readAt: string }
  | { readonly type: "deleted"; readonly id: string };

/**
 * The inbox after `event`. Idempotent per notification: a created one already listed, a read of
 * a read one or a delete of one not listed changes nothing, so a request's own answer and the
 * stream's echo of it may both arrive. The unread count follows the listed notifications that
 * changed; a first page resets it to the backend's.
 */
export function inboxReducer(state: InboxState, event: InboxEvent): InboxState {
  switch (event.type) {
    case "page": {
      if (!event.more) {
        return { items: event.items, unread: event.unread, next: event.next, loaded: true };
      }
      const known = new Set(state.items.map((n) => n.id));
      const items = [...state.items, ...event.items.filter((n) => !known.has(n.id))];
      return { ...state, items, unread: event.unread, next: event.next, loaded: true };
    }
    case "created": {
      const { notification } = event;
      if (state.items.some((n) => n.id === notification.id)) return state;
      const unread = state.unread + (notification.readAt === null ? 1 : 0);
      return { ...state, items: [notification, ...state.items], unread };
    }
    case "read": {
      const ids = new Set(event.ids);
      let changed = 0;
      const items = state.items.map((n) => {
        if (!ids.has(n.id) || n.readAt !== null) return n;
        changed += 1;
        return { ...n, readAt: event.readAt };
      });
      if (changed === 0) return state;
      return { ...state, items, unread: Math.max(0, state.unread - changed) };
    }
    case "deleted": {
      const gone = state.items.find((n) => n.id === event.id);
      if (!gone) return state;
      return {
        ...state,
        items: state.items.filter((n) => n.id !== event.id),
        unread: Math.max(0, state.unread - (gone.readAt === null ? 1 : 0)),
      };
    }
  }
}

/** Whether `kind` reaches `channel`: its own cell, else the `*` row's, else on. */
export function preferenceOf(
  prefs: NotificationPreferences,
  kind: string,
  channel: string,
): PreferenceState {
  return prefs.matrix[kind]?.[channel] ?? prefs.matrix[ANY_KIND]?.[channel] ?? "on";
}

/** `prefs` with the cell `kind` × `channel` set to `state`. */
export function withPreference(
  prefs: NotificationPreferences,
  kind: string,
  channel: string,
  state: PreferenceState,
): NotificationPreferences {
  const row = { ...prefs.matrix[kind], [channel]: state };
  return { ...prefs, matrix: { ...prefs.matrix, [kind]: row } };
}

/**
 * The matrix rows: the backend's own kinds, the kinds the matrix or `seen` (e.g. the inbox)
 * name, in that order, each once, and `*` last.
 */
export function preferenceKinds(
  prefs: NotificationPreferences,
  seen: readonly string[] = [],
): string[] {
  const kinds = new Set([...SERVER_KINDS, ...Object.keys(prefs.matrix), ...seen]);
  kinds.delete(ANY_KIND);
  return [...kinds, ANY_KIND];
}

/** The user's watches in one workspace as far as this client has read them. */
export interface WatchState {
  /** Newest first, at most one per card. */
  readonly items: readonly Watch[];
  /** A list arrived. */
  readonly loaded: boolean;
}

export const EMPTY_WATCHES: WatchState = { items: [], loaded: false };

/** What changes the watches: a list read, a watch the backend stored, one removed. */
export type WatchEvent =
  | { readonly type: "list"; readonly items: readonly Watch[] }
  | { readonly type: "put"; readonly watch: Watch }
  | { readonly type: "removed"; readonly id: string };

/**
 * The watches after `event`: a list replaces them; a stored watch replaces the one with its id or
 * card (a second post updates `subtree`), else goes first; a removal of one not listed changes
 * nothing.
 */
export function watchesReducer(state: WatchState, event: WatchEvent): WatchState {
  switch (event.type) {
    case "list":
      return { items: event.items, loaded: true };
    case "put": {
      const { watch } = event;
      const rest = state.items.filter((w) => w.id !== watch.id && w.cardId !== watch.cardId);
      const at = state.items.findIndex((w) => w.id === watch.id || w.cardId === watch.cardId);
      const items = at === -1 ? [watch, ...rest] : [...rest.slice(0, at), watch, ...rest.slice(at)];
      return { ...state, items };
    }
    case "removed": {
      if (!state.items.some((w) => w.id === event.id)) return state;
      return { ...state, items: state.items.filter((w) => w.id !== event.id) };
    }
  }
}

/** The watch on `cardId`, else undefined. */
export function watchOf(state: WatchState, cardId: string): Watch | undefined {
  return state.items.find((w) => w.cardId === cardId);
}
