/**
 * What both modes of `HttpStorageAdapter` share (spec 06-persistence-sync §7–§8): the connection
 * state behind `SyncStatus` and the channel to the persistence loop. No I/O and no browser globals.
 */
import { type CardId, SAVED_STATUS, type SyncConflict, type SyncStatus } from "../model";
import { messageOf } from "../refusal";
import { type CacheBatch, type CacheMirror, type CacheStore, createCacheMirror } from "./cache";
import type { Persisted } from "./persisted";
import {
  CLEARED_CACHE,
  GONE_MESSAGES,
  goneOf,
  type Problem,
  ProblemError,
  retried,
} from "./problem";
import { createRetry } from "./retry";

const BACKOFF_MAX_MS = 60_000;
const SIGN_IN_REQUIRED = "Sign in required";

/** What both transports share. */
export interface BackendLink {
  readonly ready: () => boolean;
  /** `GET /capabilities`. */
  readonly connect: () => Promise<void>;
  /**
   * Publishes the registered card types once per capabilities fetch; the connection calls it
   * whenever the backend answered, so a load or a reconnect publishes once.
   */
  readonly publishSchemas: () => void;
  /** The `loginUrl` of the auth scheme the client uses, for a 401. */
  readonly loginUrl: () => string | undefined;
  /** Advertises `features.import`: a replacing import goes to `POST …/import`. */
  readonly imports: () => boolean;
}

/** The standing `error` status. */
interface Failure {
  readonly message: string;
  readonly loginUrl?: string;
  /** A write refused for its content (4xx): only a new save clears it. */
  readonly sticky: boolean;
}

interface Connection {
  readonly failure: () => Failure | null;
  readonly offline: () => boolean;
  /**
   * Records a refusal as the status; 5xx and 429 are retried. Any other refusal of a write is
   * sticky: a later successful read does not clear it.
   */
  readonly fail: (problem: Problem, write?: boolean) => void;
  /** Network failures (fetch's TypeError) go offline; anything else becomes the status. */
  readonly failed: (error: unknown) => void;
  readonly goOffline: () => void;
  /** The backend answered; a sticky failure stays. */
  readonly synced: () => void;
  /** A new save: a sticky failure no longer holds. */
  readonly unstick: () => void;
  /** `online`: the pending retry runs now. */
  readonly retryNow: () => void;
  /** `error` or `offline`, else `busy`. */
  readonly status: (
    busy: SyncStatus["state"],
  ) => Pick<SyncStatus, "state" | "lastSyncedAt" | "message" | "loginUrl">;
}

/**
 * `reconnect` runs after each backoff delay, `onSynced` whenever the backend answered, `onOffline`
 * when it becomes unreachable.
 */
function createConnection(options: {
  readonly reconnect: () => Promise<void>;
  readonly loginUrl: () => string | undefined;
  readonly onSynced: () => void;
  readonly onOffline?: () => void;
}): Connection {
  let failure: Failure | null = null;
  let offline = false;
  let lastSyncedAt: string | undefined;

  const retry = createRetry(() => void options.reconnect(), BACKOFF_MAX_MS);
  const fail = (problem: Problem, write = false) => {
    const url = problem.status === 401 ? options.loginUrl() : undefined;
    const again = retried(problem.status);
    failure = {
      message: problem.status === 401 ? SIGN_IN_REQUIRED : problem.title,
      ...(url ? { loginUrl: url } : {}),
      sticky: write && !again,
    };
    if (again) retry.schedule();
  };
  const goOffline = () => {
    offline = true;
    options.onOffline?.();
    retry.schedule();
  };

  return {
    failure: () => failure,
    offline: () => offline,
    fail,
    failed(error) {
      if (error instanceof TypeError) goOffline();
      else
        fail(
          error instanceof ProblemError
            ? error.problem
            : { type: "about:blank", title: messageOf(error), status: 0 },
        );
    },
    goOffline,
    synced() {
      offline = false;
      if (!failure?.sticky) failure = null;
      retry.reset();
      lastSyncedAt = new Date().toISOString();
      options.onSynced();
    },
    unstick() {
      if (failure?.sticky) failure = null;
    },
    retryNow() {
      retry.stop();
      void options.reconnect();
    },
    status(busy) {
      return {
        state: failure ? "error" : offline ? "offline" : busy,
        ...(lastSyncedAt ? { lastSyncedAt } : {}),
        ...(failure ? { message: failure.message } : {}),
        ...(failure?.loginUrl ? { loginUrl: failure.loginUrl } : {}),
      };
    },
  };
}

type Dropped = NonNullable<SyncStatus["dropped"]>[number];
type Rejected = NonNullable<SyncStatus["rejected"]>[number];

export interface Channel {
  readonly listeners: Set<(state: Persisted) => void>;
  readonly onStatus: (listener: (status: SyncStatus) => void) => () => void;
  /** Sends the status to the listeners; `dropped` and `rejected` go out once. */
  readonly report: () => void;
  readonly notice: (dropped: readonly Dropped[], rejected?: readonly Rejected[]) => void;
  /**
   * Hands `next` to the listeners. Returns the state a `save` handed in meanwhile (the persistence
   * loop flushing its debounce), made on the state before `next`; null when none.
   */
  readonly deliver: (next: Persisted) => Persisted | null;
  /** Whether `save` is called while a state is delivered: it is held for `deliver`. */
  readonly hold: (state: Persisted) => boolean;
}

/** `status` gives the mode's status without the one-shot notices. */
function createChannel(status: () => SyncStatus): Channel {
  const listeners = new Set<(state: Persisted) => void>();
  const statusListeners = new Set<(status: SyncStatus) => void>();
  let dropped: Dropped[] = [];
  let rejected: Rejected[] = [];
  let delivering = false;
  let savedDuring: Persisted | null = null;
  const current = (): SyncStatus => {
    const out = {
      ...SAVED_STATUS,
      ...status(),
      ...(dropped.length > 0 ? { dropped } : {}),
      ...(rejected.length > 0 ? { rejected } : {}),
    };
    dropped = [];
    rejected = [];
    return out;
  };
  return {
    listeners,
    onStatus(listener) {
      statusListeners.add(listener);
      listener(current());
      return () => statusListeners.delete(listener);
    },
    report() {
      if (statusListeners.size === 0) return;
      const out = current();
      for (const listener of statusListeners) listener(out);
    },
    notice(more, refused = []) {
      dropped = [...dropped, ...more];
      rejected = [...rejected, ...refused];
    },
    deliver(next) {
      delivering = true;
      try {
        for (const listener of listeners) listener(next);
      } finally {
        delivering = false;
      }
      const edited = savedDuring;
      savedDuring = null;
      return edited;
    },
    hold(state) {
      if (!delivering) return false;
      savedDuring = state;
      return true;
    },
  };
}

interface Shell<T> {
  readonly connection: Connection;
  readonly channel: Channel;
  readonly mirror: CacheMirror<T>;
  /** The workspace was deleted, or the caller lost access: for good. */
  readonly gone: () => boolean;
  /** A failure: a gone workspace, else the connection's status. */
  readonly fail: (error: unknown) => void;
  /** Asks for the capabilities when they are not known yet, then polls. */
  readonly reconnect: () => Promise<void>;
}

/**
 * The parts both modes wire the same way. `onGone` runs once, before the status reports it: the
 * mode stops and forgets what it held. A deleted workspace's device cache is cleared once its
 * pending writes settled.
 */
export function createShell<T>(options: {
  readonly transport: BackendLink;
  readonly cache: CacheStore;
  readonly batch: (prev: T | null, next: T) => CacheBatch;
  readonly status: () => {
    readonly state: SyncStatus["state"];
    readonly pending: number;
    readonly conflicts: readonly SyncConflict[];
  };
  readonly poll: () => Promise<void>;
  readonly onGone: (kind: "deleted" | "lost") => void;
  readonly onOffline?: () => void;
}): Shell<T> {
  const { transport, cache, onOffline } = options;
  let gone: "deleted" | "lost" | null = null;
  const reconnect = async () => {
    if (gone) return;
    try {
      if (!transport.ready()) await transport.connect();
    } catch (error) {
      connection.failed(error);
      channel.report();
      return;
    }
    await options.poll();
  };
  const connection = createConnection({
    reconnect,
    loginUrl: transport.loginUrl,
    onSynced: transport.publishSchemas,
    ...(onOffline ? { onOffline } : {}),
  });
  const channel = createChannel(() => {
    const { state, pending, conflicts } = options.status();
    return {
      ...connection.status(conflicts.length > 0 ? "conflict" : state),
      pending,
      conflicts,
      ...(mirror.failed() ? { cacheFailed: true } : {}),
      ...(gone ? { state: "error" as const, message: GONE_MESSAGES[gone], gone } : {}),
    };
  });
  const mirror = createCacheMirror(cache, options.batch, () => channel.report());
  return {
    connection,
    channel,
    mirror,
    gone: () => gone !== null,
    fail(error) {
      const kind = goneOf(error);
      if (!kind) connection.failed(error);
      if (!kind || gone) return;
      gone = kind;
      options.onGone(kind);
      if (kind === "deleted") {
        void mirror
          .settled()
          .then(() => cache.write(CLEARED_CACHE))
          .catch(() => undefined);
      }
      channel.report();
    },
    reconnect,
  };
}

/** `list` with the entries of `more` replacing those of the same cards. */
export function withConflicts<T extends { readonly id: CardId }>(
  list: readonly T[],
  more: readonly T[],
): T[] {
  const ids = new Set(more.map((c) => c.id));
  return [...list.filter((c) => !ids.has(c.id)), ...more];
}

/**
 * One mode of `HttpStorageAdapter`, driven by the adapter: `load` after the capabilities were asked
 * for (with the error when that failed), `tick` on each poll interval and when the page becomes
 * visible, `start` / `stop` with the first and last external-state listener. `resync` reads the
 * whole workspace again (sync mode: from no checkpoint), for cards the caller can read since a
 * redeemed link; it resolves once the result was delivered.
 */
export interface SyncMode {
  readonly channel: Channel;
  readonly load: (capsError?: unknown) => Promise<Persisted | null>;
  readonly save: (state: Persisted) => void;
  /** `save` of a whole-workspace replacement (an import). */
  readonly replace: (state: Persisted) => void;
  readonly resolveConflict: (id: CardId, keep: "mine" | "theirs") => void;
  readonly tick: () => void;
  /** One pull now (sync mode: from the checkpoint; document mode: a conditional GET). */
  readonly refresh: () => Promise<void>;
  readonly resync: () => Promise<void>;
  readonly online: () => void;
  readonly start: () => void;
  readonly stop: () => void;
  /**
   * Whether card `id` is a local create the server has not applied yet; absent in document mode,
   * which has none.
   */
  readonly unsent?: (id: CardId) => boolean;
}
