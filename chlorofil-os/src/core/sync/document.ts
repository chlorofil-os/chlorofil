/**
 * Document mode of `HttpStorageAdapter` (spec 06-persistence-sync §1.1; L0/L1): `load` = `GET
 * …/document`, `save` = `PUT …/document` with `If-Match` (`If-None-Match: *` when the server has no
 * document), a 412 or a changed poll result merged per card and field (merge.ts). Polls `GET
 * …/document` with `If-None-Match` on each `tick`. No I/O of its own and no browser globals: the
 * network goes through a `DocumentTransport` (core/browser/documentTransport.ts) and the cache
 * through a `CacheStore`, as the sync engine's do: records `etag`, `server` and `pending`, each
 * written when it changed (decision 268).
 */
import type { CardId, SyncConflict } from "../model";
import { parseWorkspace } from "../validate";
import { type CacheBatch, type CacheStore, createCacheMirror } from "./cache";
import {
  type BackendLink,
  createChannel,
  createConnection,
  type SyncMode,
  withConflicts,
} from "./connection";
import { applyHeld, type HeldValues, mergeTrees, repairTrash } from "./merge";
import { checked, type Persisted } from "./persisted";
import { CLEARED_CACHE, GONE_MESSAGES, goneOf, goneOfProblem, type Problem } from "./problem";

/** A document the server answered 200 with (unparsed) and its ETag. */
export interface DocumentAnswer {
  readonly body: unknown;
  readonly etag: string | null;
}

/**
 * A write's outcome: the new ETag (null when the server sent none), or the Problem of a refusal.
 */
export type Written = { readonly etag: string | null } | { readonly refused: Problem };

/**
 * Document mode's network (contract/openapi.yaml L0/L1). Every call rejects with a
 * `ProblemError` for a refusal it does not return, or a TypeError when the network fails.
 */
export interface DocumentTransport extends BackendLink {
  /** `GET …/document`, with `If-None-Match: etag` when given: "same" = 304, "missing" = 404. */
  readonly getDocument: (etag: string | null) => Promise<DocumentAnswer | "same" | "missing">;
  /**
   * `PUT …/document` with `If-Match: etag` (`If-None-Match: *` when null): the new ETag (the
   * header, else the body's `rev`), "stale" (412), or the Problem of any other refusal.
   */
  readonly putDocument: (doc: Persisted, etag: string | null) => Promise<Written | "stale">;
  /** With `features.import`: `POST …/import` of `tree` with `If-Match: etag`; "stale" = 412. */
  readonly importDocument: (tree: Persisted["tree"], etag: string) => Promise<Written | "stale">;
}

/** What document mode caches (spec 06-persistence-sync §1.1). */
interface Cache {
  /** ETag of `server`; null = the server has no document (the next PUT creates it). */
  readonly etag: string | null;
  /** The last server document the local edits start from. */
  readonly server: Persisted | null;
  /** Local document not yet acknowledged by the server. */
  readonly pending: Persisted | null;
}

/** A document answer parsed: the document (null when invalid) and its ETag. */
interface Fetched {
  readonly doc: Persisted | null;
  readonly etag: string | null;
}

/**
 * Strips device-only `ui.toolApprovals` before sending to or adopting from the server (decision
 * 265).
 */
function withoutToolApprovals(state: Persisted): Persisted {
  if (!("toolApprovals" in state.ui)) return state;
  const ui: { -readonly [K in keyof Persisted["ui"]]: Persisted["ui"][K] } = { ...state.ui };
  delete ui.toolApprovals;
  return { tree: state.tree, ui };
}

/**
 * Attaches `local`'s `ui.toolApprovals` onto `target` so server adoption keeps device approvals.
 */
function withLocalApprovals(target: Persisted, local: Persisted | null): Persisted {
  const clean = withoutToolApprovals(target);
  const localApprovals = local?.ui.toolApprovals;
  if (!localApprovals || localApprovals.length === 0) return clean;
  return { tree: clean.tree, ui: { ...clean.ui, toolApprovals: localApprovals } };
}

/**
 * `answer`'s workspace document, or null when the payload is not a valid one (spec
 * 06-persistence-sync §2.2).
 */
function fetchedOf({ body, etag }: DocumentAnswer): Fetched {
  const result = parseWorkspace(body);
  if (!result.ok) {
    console.warn(`ChloroFilOS: the server's workspace is invalid (${result.error}); replacing it.`);
  }
  return { doc: result.ok ? withoutToolApprovals(result.state) : null, etag };
}

/** The cached state of `records`, or null when there is none. */
function cachedDocument(records: ReadonlyMap<string, unknown>): Cache | null {
  if (records.size === 0) return null;
  const doc = (key: string) => {
    const value = records.get(key);
    const result = value === null || value === undefined ? null : parseWorkspace(value);
    return result?.ok ? result.state : null;
  };
  const tag = records.get("etag");
  return {
    etag: typeof tag === "string" ? tag : null,
    server: doc("server"),
    pending: doc("pending"),
  };
}

/** The records of `next` that differ from `prev` (all of them, after a `clear`, without one). */
function documentBatch(prev: Cache | null, next: Cache): CacheBatch {
  const put = new Map<string, unknown>();
  for (const key of ["etag", "server", "pending"] as const) {
    if (prev?.[key] !== next[key]) put.set(key, next[key]);
  }
  return { clear: prev === null, put, remove: new Set() };
}

/**
 * Document mode over `transport` and `cache`. A `save` that arrives while a merged state is
 * delivered (the persistence loop flushing its window, spec 06-persistence-sync §1.1) is merged
 * onto it and delivered again. An import (`replace`) with `features.import` is sent as `POST
 * …/import`, replacing whatever the server holds (a 412 only refreshes the ETag), then the document
 * is put as usual so the server has this device's `ui` too; an import that finds no server document
 * creates it with the `PUT`. A `GET` or `PUT` refused 410 `workspace-gone` or 403 `not-member`
 * (decision 320) stops it for good: no poll or push again, saves ignored, the status reporting
 * `gone`, and a deleted workspace's device cache cleared.
 */
export function createDocumentMode(transport: DocumentTransport, cache: CacheStore): SyncMode {
  let etag: string | null = null;
  let server: Persisted | null = null;
  let pending: Persisted | null = null;
  let app: Persisted | null = null;
  let replacing: Persisted | null = null;
  let conflicts: readonly SyncConflict[] = [];
  const held = new Map<CardId, HeldValues>();
  let inFlight = false;
  let gone: "deleted" | "lost" | null = null;

  const connection = createConnection({
    reconnect: () => reconnect(),
    loginUrl: transport.loginUrl,
    onSynced: transport.publishSchemas,
  });
  const channel = createChannel(() => ({
    ...connection.status(
      conflicts.length > 0 ? "conflict" : inFlight || pending ? "syncing" : "saved",
    ),
    pending: pending ? 1 : 0,
    conflicts,
    ...(mirror.failed() ? { cacheFailed: true } : {}),
    ...(gone ? { state: "error" as const, message: GONE_MESSAGES[gone], gone } : {}),
  }));
  const mirror = createCacheMirror(cache, documentBatch, () => channel.report());

  const writeCache = () => {
    if (!gone) mirror.sync({ etag, server, pending });
  };

  /** The workspace is gone (decision 320): nothing is sent again; a deleted one's cache goes. */
  const markGone = (kind: "deleted" | "lost") => {
    if (gone) return;
    gone = kind;
    pending = null;
    conflicts = [];
    held.clear();
    if (kind === "deleted") {
      void mirror
        .settled()
        .then(() => cache.write(CLEARED_CACHE))
        .catch(() => undefined);
    }
    channel.report();
  };

  /** A failure: a gone workspace (decision 320), else the connection's status. */
  const failed = (error: unknown) => {
    const kind = goneOf(error);
    if (kind) markGone(kind);
    else connection.failed(error);
  };

  /** `GET …/document` with `If-None-Match` the known ETag; null = 404 (the server has none). */
  const getChanged = async (): Promise<Fetched | "same" | null> => {
    const got = await transport.getDocument(etag);
    return got === "missing" ? null : got === "same" ? got : fetchedOf(got);
  };

  /**
   * Hands `next` to the listeners; a save made meanwhile is merged onto it and delivered too, also
   * the first one of a visit that started offline, which has no document before it.
   */
  const deliver = (next: Persisted) => {
    const before = app;
    app = next;
    const edited = channel.deliver(next);
    if (!edited) return;
    const rebased = merge(before, edited, next);
    pending = rebased;
    deliver(rebased);
  };

  /**
   * Local over `ancestor` merged with `current` (spec 06-persistence-sync §7); conflicts are added
   * to the list.
   */
  const merge = (ancestor: Persisted | null, local: Persisted, current: Persisted): Persisted => {
    const result = mergeTrees(
      ancestor?.tree ?? null,
      local.tree,
      current.tree,
      new Date().toISOString(),
    );
    const theme = local.ui.theme === ancestor?.ui.theme ? current.ui.theme : local.ui.theme;
    const merged = checked({ tree: repairTrash(result.tree), ui: { ...local.ui, theme } });
    if (!merged) return withLocalApprovals(current, local);
    for (const [id, values] of result.held) held.set(id, values);
    channel.notice(result.dropped);
    conflicts = withConflicts(conflicts, result.conflicts);
    return merged;
  };

  /**
   * A newer server document: merged with pending edits (if any) and delivered; an import still to
   * send replaces it, so only the merge base moves.
   */
  const integrate = ({ doc, etag: tag }: Fetched) => {
    etag = tag;
    if (!doc) {
      server = null;
      pending ??= app;
    } else if (pending && pending === replacing) {
      server = withLocalApprovals(doc, app ?? pending);
    } else if (pending) {
      const merged = merge(server, pending, doc);
      server = withLocalApprovals(doc, pending);
      pending = merged;
      deliver(merged);
    } else {
      const adopted = withLocalApprovals(doc, app ?? server);
      server = adopted;
      deliver(adopted);
    }
    writeCache();
  };

  /** Whether a PUT may start: one at a time, something pending, online, no standing failure. */
  const canPush = () =>
    !gone &&
    !inFlight &&
    !!pending &&
    transport.ready() &&
    !connection.offline() &&
    !connection.failure();
  /** `inFlight` read through a call: a push may start while a GET awaits. */
  const busy = () => inFlight;

  /**
   * One write at a time; a 412 fetches the current document, merges, and puts again (an import is
   * sent again, `integrate`).
   */
  const push = async (): Promise<void> => {
    if (!canPush() || !pending) return;
    const doc = pending;
    const importAt = replacing === doc ? etag : null;
    inFlight = true;
    channel.report();
    try {
      const put =
        importAt !== null
          ? await transport.importDocument(doc.tree, importAt)
          : await transport.putDocument(withoutToolApprovals(doc), etag);
      if (put === "stale") {
        const current = await transport.getDocument(null);
        if (current === "missing") etag = null;
        else if (current !== "same") integrate(fetchedOf(current));
      } else if ("refused" in put) {
        const kind = goneOfProblem(put.refused);
        if (kind) markGone(kind);
        else connection.fail(put.refused, true);
      } else {
        etag = put.etag;
        server = doc;
        if (importAt !== null) replacing = null;
        else if (pending === doc) pending = null;
        connection.unstick();
        connection.synced();
        writeCache();
      }
    } catch (error) {
      failed(error);
    } finally {
      inFlight = false;
      channel.report();
    }
    if (canPush()) void push();
  };

  /**
   * A conditional GET: a changed document is integrated, then pending edits are pushed. Without
   * capabilities yet (loaded while the backend was unreachable) it reconnects first.
   */
  const poll = async (): Promise<void> => {
    if (inFlight || gone) return;
    if (!transport.ready()) return reconnect();
    try {
      const got = await getChanged();
      connection.synced();
      if (got === null) {
        etag = null;
        writeCache();
      } else if (got !== "same" && !busy()) {
        integrate(got);
      }
    } catch (error) {
      failed(error);
    }
    channel.report();
    void push();
  };

  const reconnect = async () => {
    if (!transport.ready()) {
      try {
        await transport.connect();
      } catch (error) {
        connection.failed(error);
        channel.report();
        return;
      }
    }
    await poll();
  };

  /** A local state: pending until a PUT stores it. */
  const save = (state: Persisted) => {
    if (gone || channel.hold(state)) return;
    if (replacing !== null && replacing === pending) replacing = state;
    app = state;
    pending = state;
    connection.unstick();
    writeCache();
    channel.report();
    void push();
  };

  return {
    channel,
    async load(capsError) {
      const records = await cache.read().catch(() => null);
      const cached = records ? cachedDocument(records) : null;
      if (cached) ({ etag, server, pending } = cached);
      mirror.seed(cached);
      if (transport.ready()) {
        try {
          const got = await getChanged();
          connection.synced();
          if (got === null) etag = null;
          else if (got !== "same") {
            etag = got.etag;
            const localBefore = pending ?? server;
            if (pending && got.doc) pending = merge(server, pending, got.doc);
            server = got.doc ? withLocalApprovals(got.doc, localBefore) : null;
          }
          writeCache();
        } catch (error) {
          failed(error);
        }
      } else {
        connection.failed(capsError);
      }
      if (gone) {
        app = null;
        channel.report();
        return null;
      }
      app = pending ?? server;
      channel.report();
      void push();
      return app;
    },
    save,
    replace(state) {
      replacing = transport.imports() ? state : null;
      save(state);
    },
    resolveConflict(id, keep) {
      const values = held.get(id);
      held.delete(id);
      conflicts = conflicts.filter((c) => c.id !== id);
      const next =
        keep === "mine" && values && app
          ? checked({ ...app, tree: applyHeld(app.tree, id, values) })
          : null;
      if (next && app && next.tree !== app.tree) {
        pending = next;
        deliver(next);
        writeCache();
        void push();
      }
      channel.report();
    },
    tick: () => void poll(),
    refresh: poll,
    resync: poll,
    online: () => connection.retryNow(),
    start: () => undefined,
    stop: () => undefined,
  };
}
