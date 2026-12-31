/**
 * Document mode of `HttpStorageAdapter` (spec 06-persistence-sync §1.1; L0/L1): the whole tree by
 * `GET` and `PUT` with ETags, a 412 or a changed poll result merged per card and field. `ui` stays
 * on the device, in the cache, as in sync mode (decision 327). No I/O of its own and no browser
 * globals.
 */
import { isPlainObject } from "../jsonSchema";
import type { CardId, SyncConflict } from "../model";
import { parseWorkspace } from "../validate";
import { initialState } from "../workspace";
import type { CacheBatch, CacheStore } from "./cache";
import { type BackendLink, createShell, type SyncMode, withConflicts } from "./connection";
import { applyHeld, type HeldValues, mergeTrees, repairTrash } from "./merge";
import { checked, type Persisted } from "./persisted";
import { goneOfProblem, type Problem, ProblemError } from "./problem";

/** A document the server answered 200 with (unparsed) and its ETag. */
export interface DocumentAnswer {
  readonly body: unknown;
  readonly etag: string | null;
}

/** The new ETag (null when the server sent none), or the Problem of a refusal. */
export type Written = { readonly etag: string | null } | { readonly refused: Problem };

/**
 * Document mode's network (contract/openapi.yaml L0/L1). Every call rejects with a `ProblemError`
 * for a refusal it does not return, or a TypeError when the network fails.
 */
export interface DocumentTransport extends BackendLink {
  /** `GET …/document`, with `If-None-Match: etag` when given: "same" = 304, "missing" = 404. */
  readonly getDocument: (etag: string | null) => Promise<DocumentAnswer | "same" | "missing">;
  /**
   * `PUT …/document` of `tree` alone, no `ui`, with `If-Match: etag` (`If-None-Match: *` when
   * null); "stale" = 412.
   */
  readonly putDocument: (
    tree: Persisted["tree"],
    etag: string | null,
  ) => Promise<Written | "stale">;
  /** With `features.import`: `POST …/import` of `tree` with `If-Match: etag`; "stale" = 412. */
  readonly importDocument: (tree: Persisted["tree"], etag: string) => Promise<Written | "stale">;
}

interface Cache {
  /** ETag of `server`; null = the server has no document (the next PUT creates it). */
  readonly etag: string | null;
  /** The last server document the local edits start from. */
  readonly server: Persisted | null;
  /** Local document not yet acknowledged by the server. */
  readonly pending: Persisted | null;
  /** The device's `ui` as stored (unchecked); null = none yet. */
  readonly ui: unknown;
}

/** `doc` is null when the answer is invalid. */
interface Fetched {
  readonly doc: Persisted | null;
  readonly etag: string | null;
}

/** `ui.toolApprovals` belongs to the device: it is never taken from the server (decision 265). */
function withoutToolApprovals(state: Persisted): Persisted {
  if (!("toolApprovals" in state.ui)) return state;
  const ui: { -readonly [K in keyof Persisted["ui"]]: Persisted["ui"][K] } = { ...state.ui };
  delete ui.toolApprovals;
  return { tree: state.tree, ui };
}

/** Whether `a` and `b` are the same tree, by identity or by value. */
function sameTree(a: Persisted["tree"], b: Persisted["tree"] | undefined): boolean {
  return a === b || (b !== undefined && JSON.stringify(a) === JSON.stringify(b));
}

/**
 * `doc` is null when the payload's tree is not valid. A document without a valid `ui` (none is
 * sent since decision 327) gets the initial one: the server's `ui` only seeds a device that has
 * none.
 */
function fetchedOf({ body, etag }: DocumentAnswer): Fetched {
  let result = parseWorkspace(body);
  if (!result.ok && isPlainObject(body)) {
    const bare = parseWorkspace({ tree: body["tree"], ui: initialState.ui });
    if (bare.ok) result = bare;
  }
  if (!result.ok) {
    console.warn(`ChloroFilOS: the server's workspace is invalid (${result.error}); replacing it.`);
  }
  return { doc: result.ok ? withoutToolApprovals(result.state) : null, etag };
}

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
    ui: records.get("ui") ?? null,
  };
}

/** The records of `next` that differ from `prev`; without one all of them, after a `clear`. */
function documentBatch(prev: Cache | null, next: Cache): CacheBatch {
  const put = new Map<string, unknown>();
  for (const key of ["etag", "server", "pending", "ui"] as const) {
    if (prev?.[key] !== next[key]) put.set(key, next[key]);
  }
  return { clear: prev === null, put, remove: new Set() };
}

/**
 * A save that changes only `ui` is written to the device cache, never put; every state handed to
 * the listeners carries the device's `ui`, pruned to its tree. The server's `ui` is taken only when
 * the device has none (its first load, an older client's document). An import with
 * `features.import` goes as `POST …/import`, replacing whatever the server holds; then the tree is
 * put as usual, so the server also has the dock cards an export file leaves out.
 */
export function createDocumentMode(transport: DocumentTransport, cache: CacheStore): SyncMode {
  let etag: string | null = null;
  let server: Persisted | null = null;
  let pending: Persisted | null = null;
  let ui: Persisted["ui"] | null = null;
  let app: Persisted | null = null;
  let replacing: Persisted | null = null;
  let conflicts: readonly SyncConflict[] = [];
  const held = new Map<CardId, HeldValues>();
  let inFlight = false;

  const { connection, channel, mirror, gone, fail, reconnect } = createShell({
    transport,
    cache,
    batch: documentBatch,
    status: () => ({
      state: inFlight || pending ? "syncing" : "saved",
      pending: pending ? 1 : 0,
      conflicts,
    }),
    poll: () => poll(),
    onGone() {
      pending = null;
      conflicts = [];
      held.clear();
    },
  });

  const writeCache = () => {
    if (!gone()) mirror.sync({ etag, server, pending, ui });
  };

  /** `tree` with the device's `ui` (the initial one when it has none or it is invalid), pruned. */
  const onDevice = (tree: Persisted["tree"]): Persisted | null =>
    checked({ tree, ui: ui ?? initialState.ui }) ?? checked({ tree, ui: initialState.ui });

  /** Null = 404 (the server has no document). */
  const getChanged = async (): Promise<Fetched | "same" | null> => {
    const got = await transport.getDocument(etag);
    return got === "missing" ? null : got === "same" ? got : fetchedOf(got);
  };

  /**
   * Hands `next` to the listeners; a save made meanwhile is merged onto it and delivered too, also
   * the first one of a visit that started offline, which has no document before it. A save of `ui`
   * alone only keeps that `ui`.
   */
  const deliver = (next: Persisted) => {
    const before = app;
    app = next;
    const edited = channel.deliver(next);
    if (!edited) return;
    ui = edited.ui;
    if (before && sameTree(edited.tree, before.tree)) {
      app = { tree: next.tree, ui: edited.ui };
      return;
    }
    const rebased = merge(before, edited, next);
    pending = rebased;
    deliver(rebased);
  };

  /**
   * Local over `ancestor` merged with `current`, with the device's `ui`; conflicts are added to the
   * list.
   */
  const merge = (ancestor: Persisted | null, local: Persisted, current: Persisted): Persisted => {
    const result = mergeTrees(
      ancestor?.tree ?? null,
      local.tree,
      current.tree,
      new Date().toISOString(),
    );
    const merged = checked({ tree: repairTrash(result.tree), ui: ui ?? local.ui });
    if (!merged) return onDevice(current.tree) ?? current;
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
    if (doc) ui ??= doc.ui;
    if (!doc) {
      server = null;
      pending ??= app;
    } else if (pending && pending === replacing) {
      server = doc;
    } else if (pending) {
      const merged = merge(server, pending, doc);
      server = doc;
      pending = merged;
      deliver(merged);
    } else {
      server = doc;
      deliver(onDevice(doc.tree) ?? doc);
    }
    writeCache();
  };

  /** One at a time, something pending, online, no standing failure. */
  const canPush = () =>
    !gone() &&
    !inFlight &&
    !!pending &&
    transport.ready() &&
    !connection.offline() &&
    !connection.failure();
  /** `inFlight` read through a call: a push may start while a GET awaits. */
  const busy = () => inFlight;
  /** `pending` read through a call: a save may replace it while a PUT awaits. */
  const pendingTree = () => pending?.tree;

  /** A 412 fetches the current document, merges, and puts again (an import is sent again). */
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
          : await transport.putDocument(doc.tree, etag);
      if (put === "stale") {
        const current = await transport.getDocument(null);
        if (current === "missing") etag = null;
        else if (current !== "same") integrate(fetchedOf(current));
      } else if ("refused" in put) {
        if (goneOfProblem(put.refused)) fail(new ProblemError(put.refused));
        else connection.fail(put.refused, true);
      } else {
        etag = put.etag;
        server = doc;
        if (importAt !== null) replacing = null;
        else if (sameTree(doc.tree, pendingTree())) pending = null;
        connection.unstick();
        connection.synced();
        writeCache();
      }
    } catch (error) {
      fail(error);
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
    if (inFlight || gone()) return;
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
      fail(error);
    }
    channel.report();
    void push();
  };

  /**
   * Pending until a PUT stores it; with the tree the server holds and nothing pending (`ui` alone
   * changed), only cached. `whole` (an import) is always pending.
   */
  const save = (state: Persisted, whole = false) => {
    if (gone() || channel.hold(state)) return;
    ui = state.ui;
    app = state;
    if (!whole && !pending && server && sameTree(state.tree, server.tree)) {
      writeCache();
      channel.report();
      return;
    }
    if (replacing !== null && replacing === pending) replacing = state;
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
      const stored = pending ?? server;
      if (cached && stored) {
        const own = parseWorkspace({ tree: stored.tree, ui: cached.ui });
        ui = own.ok ? own.state.ui : stored.ui;
      }
      mirror.seed(cached);
      if (transport.ready()) {
        try {
          const got = await getChanged();
          connection.synced();
          if (got === null) etag = null;
          else if (got !== "same") {
            etag = got.etag;
            if (got.doc) ui ??= got.doc.ui;
            if (pending && got.doc) pending = merge(server, pending, got.doc);
            server = got.doc;
          }
        } catch (error) {
          fail(error);
        }
      } else {
        connection.failed(capsError);
      }
      if (gone()) {
        app = null;
        channel.report();
        return null;
      }
      const base = pending ?? server;
      app = base ? onDevice(base.tree) : null;
      if (app) ui = app.ui;
      writeCache();
      channel.report();
      void push();
      return app;
    },
    save: (state) => save(state),
    replace(state) {
      replacing = transport.imports() ? state : null;
      save(state, true);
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
