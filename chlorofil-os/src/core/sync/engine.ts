/**
 * The sync engine (spec 06-persistence-sync §7; L2/L3): `save` diffs the tree into card mutations
 * (diff.ts) queued in an outbox (outbox.ts) and pushed one batch at a time; server changes come by
 * checkpoint pull (each `tick` at L2) or the stream (L3); conflicts merge per field, rejections
 * restore the card with a notice, an expired checkpoint resets, a deleted workspace (410
 * `workspace-gone`) or lost access (403 `not-member`) stops it for good (decision 314). No I/O of
 * its own and no browser globals: the network goes through a `SyncTransport`
 * (core/browser/syncTransport.ts) and the device cache (shadow, checkpoint, outbox, this device's
 * `ui`) through a `CacheStore`, one record each (core/sync/syncCache.ts, decision 268).
 */
import { isPlainObject } from "../jsonSchema";
import { type CardId, newId, ROOT_ID, type SyncConflict } from "../model";
import { initialState, initialTree } from "../workspace";
import { type CacheStore, createCacheMirror } from "./cache";
import {
  type BackendLink,
  createChannel,
  createConnection,
  type SyncMode,
  withConflicts,
} from "./connection";
import {
  changesBetween,
  isTombstone,
  parseRecord,
  recordsOf,
  type ServerRecord,
  treeOf,
  type WireCard,
  mutationOf,
} from "./diff";
import { heldParentFits, repairTrash } from "./merge";
import { keyBetween } from "./orderKey";
import {
  EMPTY_SYNC,
  enqueue,
  type HeldRecord,
  liveOf,
  type Pending,
  type PushOutcome,
  receive,
  settle,
  type SyncState,
  viewOf,
} from "./outbox";
import { checked, type Persisted } from "./persisted";
import {
  CLEARED_CACHE,
  GONE_MESSAGES,
  goneOf,
  type Problem,
  ProblemError,
  retried,
} from "./problem";
import { cachedSync, outboxOrder, syncBatch } from "./syncCache";
import { withoutSyntheticRoot, withSyntheticRoot } from "./synthetic";

/** Stream callbacks: a card event (`data` JSON and event id), a reset, an error. */
export interface StreamHandlers {
  readonly card: (data: string, id: string) => void;
  readonly reset: () => void;
  readonly error: () => void;
}

/**
 * The engine's network (contract/openapi.yaml L0–L3). Every call rejects with a `ProblemError`
 * for a refusal or a TypeError when the network fails; bodies are returned unparsed.
 */
export interface SyncTransport extends BackendLink {
  /** Advertises L3. */
  readonly streams: () => boolean;
  /**
   * Advertises L4: a caller who cannot read the root gets a synthetic one (spec 06-persistence-sync
   * §9.1).
   */
  readonly shares: () => boolean;
  /**
   * The workspace title (`GET /workspaces/{ws}`, L1), for the synthetic root; null when unknown.
   */
  readonly workspaceTitle: () => Promise<string | null>;
  readonly limits: () => { readonly maxPushMutations?: number; readonly maxPullLimit?: number };
  /**
   * `GET …/sync/pull`: the body, "missing" (404) or "expired" (410 `checkpoint-expired`); a 410
   * `workspace-gone` rejects with its `ProblemError` (decision 314).
   */
  readonly pull: (checkpoint: string | null, limit: number) => Promise<unknown>;
  /** `POST …/sync/push`: the body, or "missing" (404). */
  readonly push: (mutations: readonly unknown[]) => Promise<unknown>;
  /**
   * With `features.import`: `POST …/import` of `tree` against the document's current ETag (asked
   * for first; a 412 asks again): true = imported, false = there is no document (404).
   */
  readonly importWorkspace: (tree: Persisted["tree"]) => Promise<boolean>;
  /** The whole-workspace `PUT` with `If-None-Match: *`: true = created, false = it exists (412). */
  readonly createDocument: (tree: Persisted["tree"]) => Promise<boolean>;
  /** Opens `GET …/sync/stream` from `lastEventId`; resolves to its close. */
  readonly openStream: (
    lastEventId: string | null,
    handlers: StreamHandlers,
  ) => Promise<() => void>;
}

const PUSH_BATCH = 100;
const PULL_PAGE = 500;
/** Own revs remembered per card, to skip late echoes of the client's own pushes. */
const ACKED_PER_CARD = 16;

export { goneOf };

/** A push response body, records parsed (contract `PushResponse`). */
function outcomeOf(body: unknown): PushOutcome {
  const list = (key: string): Readonly<Record<string, unknown>>[] => {
    const value = isPlainObject(body) ? body[key] : undefined;
    return Array.isArray(value) ? value.filter(isPlainObject) : [];
  };
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    applied: list("applied").map((a) => ({
      mutationId: text(a["mutationId"]),
      rev: text(a["rev"]),
      alsoDeleted: Array.isArray(a["alsoDeleted"]) ? a["alsoDeleted"].map(text) : [],
    })),
    conflicts: list("conflicts").map((c) => ({
      mutationId: text(c["mutationId"]),
      current: parseRecord(c["current"]),
    })),
    rejected: list("rejected").map((r) => {
      const problem = isPlainObject(r["problem"]) ? r["problem"] : {};
      return {
        mutationId: text(r["mutationId"]),
        problem: { type: text(problem["type"]), title: text(problem["title"]) },
      };
    }),
  };
}

/**
 * The `mutationId`s of the next push: the outbox's prefix of at most `max` mutations, ending
 * before a second mutation of one card (it is sent once the first is applied, with its rev as
 * `baseRev`, so a card never conflicts with itself).
 */
function batchOf(outbox: readonly Pending[], max = PUSH_BATCH): Set<string> {
  const ids = new Set<string>();
  const cards = new Set<CardId>();
  for (const p of outbox) {
    if (ids.size >= Math.min(max, PUSH_BATCH) || cards.has(p.record.id)) break;
    ids.add(p.mutationId);
    cards.add(p.record.id);
  }
  return ids;
}

/**
 * A push's error when the server refused its content as a whole (400 `validation-failed`, 413
 * `payload-too-large`, spec 06-persistence-sync §5.4): sent again as is it would be refused again.
 * Any other error is thrown on.
 */
function refusedContent(error: unknown): ProblemError {
  if (error instanceof ProblemError && [400, 413].includes(error.problem.status)) return error;
  throw error;
}

/** The mutations of `batch` a `ValidationProblem`'s `errors` point at (`/mutations/<i>/…`). */
function pointedAt(problem: Problem, batch: readonly Pending[]): Pending[] {
  const errors: unknown = Reflect.get(problem, "errors");
  if (!Array.isArray(errors)) return [];
  const at = new Set(
    errors.map((e: unknown) => {
      const pointer = isPlainObject(e) ? e["pointer"] : undefined;
      return typeof pointer === "string" ? /^\/mutations\/(\d+)(?:\/|$)/.exec(pointer)?.[1] : null;
    }),
  );
  return batch.filter((_, i) => at.has(String(i)));
}

/**
 * The rev each card of the push `ids` had when the server may first have applied it: the shadow's
 * now, or for a retry (its first answer was lost) the rev it was made from.
 */
function revsBefore(
  { shadow, outbox }: SyncState,
  ids: ReadonlySet<string>,
): Map<CardId, string | null> {
  return new Map(
    outbox
      .filter((p) => ids.has(p.mutationId))
      .map((p) => [p.record.id, p.sent ? p.baseRev : (shadow.get(p.record.id)?.rev ?? null)]),
  );
}

/**
 * Whether `cache` holds a sync-mode state (the mode a reload offline resumes); false when it cannot
 * be read.
 */
export const hasSyncCache = (cache: CacheStore): Promise<boolean> =>
  cache.exists().catch(() => false);

/**
 * The engine. Status (spec 06-persistence-sync §1.3): `error`, `offline` (a network failure or a
 * stream error; retried with backoff), `conflict`, `syncing` while mutations are queued, else
 * `saved`; `cacheFailed` while the last cache write failed (decision 268). A `save` that arrives
 * while a state is delivered is diffed against the records it was made from, so the remote changes
 * in between are kept. `load` reads the cache before it asks the backend (an unreadable cache is
 * none). Once gone (decision 314) it pulls, pushes and streams no more, ignores saves and reports
 * `gone`; a deleted workspace's cache is cleared.
 */
export function createSyncEngine(transport: SyncTransport, cache: CacheStore): SyncMode {
  let sync: SyncState = EMPTY_SYNC;
  let view: ReadonlyMap<CardId, WireCard> = new Map();
  let app: Persisted | null = null;
  let conflicts: readonly SyncConflict[] = [];
  const held = new Map<CardId, HeldRecord>();
  const acked = new Map<CardId, string[]>();
  let inFlight = false;
  let missing = false;
  let replacing = false;
  let pulling: Promise<void> | null = null;
  let closeStream: (() => void) | null = null;
  let opening = false;
  let listening = false;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let title: string | null = null;
  let order: ReadonlyMap<string, number> = new Map();
  let gone: "deleted" | "lost" | null = null;
  let generation = 0;
  let streamed: ServerRecord[] | null = null;
  let most = PUSH_BATCH;

  const stopStream = () => {
    closeStream?.();
    closeStream = null;
    if (streamed) streamed = [];
  };
  const connection = createConnection({
    reconnect: () => reconnect(),
    loginUrl: transport.loginUrl,
    onSynced: transport.publishSchemas,
    onOffline: stopStream,
  });
  const channel = createChannel(() => ({
    ...connection.status(
      conflicts.length > 0 ? "conflict" : inFlight || sync.outbox.length > 0 ? "syncing" : "saved",
    ),
    pending: sync.outbox.length,
    conflicts,
    ...(mirror.failed() ? { cacheFailed: true } : {}),
    ...(gone ? { state: "error" as const, message: GONE_MESSAGES[gone], gone } : {}),
  }));
  const mirror = createCacheMirror(cache, syncBatch, () => channel.report());

  const writeCache = () => {
    if (gone) return;
    order = outboxOrder(order, sync.outbox);
    mirror.sync({
      checkpoint: sync.checkpoint,
      title,
      ui: app?.ui,
      shadow: sync.shadow,
      outbox: sync.outbox,
      order,
    });
  };

  /**
   * Records without a root at L4 (spec 06-persistence-sync §9.1): shown under a synthetic root.
   * Offline, with the capabilities unknown, pulled records without a root can only be L4's. Until
   * a recreated or imported workspace is read, none says nothing: what showed stays.
   */
  const partial = (records: ReadonlyMap<CardId, WireCard>) => {
    const known = sync.checkpoint !== null || sync.shadow.size > 0;
    return (
      (transport.ready() ? transport.shares() && (known || !app) : known) &&
      !missing &&
      !records.has(ROOT_ID)
    );
  };
  const shown = (records: ReadonlyMap<CardId, WireCard>) =>
    partial(records) ? withSyntheticRoot(records, title ?? initialTree.title) : records;
  /** The records of `tree` keyed against `against`, back in their real places when partial. */
  const placed = (tree: Persisted["tree"], against: ReadonlyMap<CardId, WireCard>) => {
    const records = recordsOf(tree, shown(against));
    return partial(against) ? withoutSyntheticRoot(records, against) : records;
  };

  /**
   * The workspace is gone (decision 314): the stream closes, nothing is sent again, and a deleted
   * one's shadow, checkpoint and outbox leave the device cache once its pending writes settled.
   */
  const markGone = (kind: "deleted" | "lost") => {
    if (gone) return;
    gone = kind;
    listening = false;
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
    stopStream();
    if (kind === "deleted") {
      sync = EMPTY_SYNC;
      view = new Map();
      conflicts = [];
      held.clear();
      acked.clear();
      void mirror
        .settled()
        .then(() => cache.write(CLEARED_CACHE))
        .catch(() => undefined);
    }
    channel.report();
  };

  /** A failure: a gone workspace (decision 314), else the connection's status. */
  const fail = (error: unknown) => {
    const kind = goneOf(error);
    if (kind) markGone(kind);
    else connection.failed(error);
  };

  const own = (id: CardId, rev: string) => acked.get(id)?.includes(rev) ?? false;

  /** Server records into the shadow; unsent edits of deleted cards are dropped with a notice. */
  const take = (records: readonly ServerRecord[]) => {
    const result = receive(sync, records, own);
    sync = result.state;
    channel.notice(result.dropped);
  };

  /**
   * `next` with no checkpoint, as a new `generation`: a pull under way sees that and starts over,
   * reading everything.
   */
  const startOver = (next: SyncState) => {
    sync = { ...next, checkpoint: null };
    acked.clear();
    generation++;
  };

  /**
   * Spec 06-persistence-sync §7.1 step 7: everything is read again from no checkpoint. The old
   * shadow shows, and is the base of new edits, until that read is complete and replaces it; the
   * outbox stays and is pushed again.
   */
  const resetSync = () => startOver(sync);

  /**
   * A complete read from no checkpoint replaces the shadow: its `pages`, then the stream events
   * that came meanwhile (`streamed`; null while no such read runs, emptied when the stream closes,
   * which then resumes from the read's checkpoint and sends them again). A rev of the client's own that a later push of it replaced gives way to
   * the record the shadow has by now.
   */
  const replaceShadow = (pages: readonly ServerRecord[], checkpoint: string | null) => {
    const { shadow } = sync;
    const records = [...pages, ...(streamed ?? [])].map((r) =>
      own(r.id, r.rev) && acked.get(r.id)?.at(-1) !== r.rev ? (shadow.get(r.id) ?? r) : r,
    );
    sync = { shadow: new Map(), checkpoint, outbox: sync.outbox };
    take(records);
  };

  /**
   * Pulls until `hasMore` is false; "missing" marks the workspace gone, "expired" resets. A reset
   * meanwhile makes the page on its way worthless: the read starts over from no checkpoint.
   */
  const pullAll = async () => {
    const limit = Math.min(PULL_PAGE, transport.limits().maxPullLimit ?? PULL_PAGE);
    let cursor = sync.checkpoint;
    let whole = cursor === null;
    let pages: ServerRecord[] = [];
    let reading = generation;
    streamed = whole ? [] : null;
    for (;;) {
      const body = await transport.pull(cursor, limit);
      if (body === "expired" && generation === reading) {
        if (cursor === null) throw new TypeError("pull: expired without a checkpoint");
        resetSync();
      }
      if (generation !== reading) {
        cursor = null;
        whole = true;
        pages = [];
        reading = generation;
        streamed = [];
        continue;
      }
      if (body === "missing") {
        missing = true;
        return;
      }
      if (!isPlainObject(body)) throw new TypeError("pull: not an object");
      const changes = Array.isArray(body["changes"]) ? body["changes"] : [];
      const records = changes.map(parseRecord).filter((r): r is ServerRecord => r !== null);
      if (typeof body["checkpoint"] === "string") cursor = body["checkpoint"];
      if (whole) pages.push(...records);
      else {
        take(records);
        sync = { ...sync, checkpoint: cursor };
      }
      if (body["hasMore"] !== true) break;
    }
    if (whole) replaceShadow(pages, cursor);
    missing = false;
  };
  const pullOnce = () =>
    (pulling ??= pullAll().finally(() => {
      pulling = null;
      streamed = null;
    }));

  /** A valid workspace of `tree` with this device's `ui` (the initial UI when that is invalid). */
  const stateOf = (tree: Persisted["tree"], ui: unknown): Persisted | null =>
    checked({ tree, ui } as Persisted) ?? checked({ tree, ui: initialState.ui });

  /** The local edits of `state` against `against` (the records it was made from), queued. */
  const ingest = (state: Persisted, against: ReadonlyMap<CardId, WireCard>) => {
    app = state;
    const records = placed(state.tree, against);
    const writes = changesBetween(against, records);
    if (writes.length > 0) sync = { ...sync, outbox: enqueue(sync, writes, newId) };
    view = records;
    writeCache();
  };

  /** Hands `next` to the listeners; a save made meanwhile is diffed against `before`. */
  const deliver = (next: Persisted, before: ReadonlyMap<CardId, WireCard>) => {
    app = next;
    const edited = channel.deliver(next);
    if (!edited) return;
    ingest(edited, before);
    refresh();
  };

  /**
   * Rebuilds the tree from shadow + outbox and delivers it when it changed. Two trash cards or a
   * misplaced `binned` (spec 06-persistence-sync §7.1 step 8) are repaired, the repair queued as
   * local edits so the server converges too.
   */
  const refresh = () => {
    const before = view;
    let next = viewOf(sync);
    const tree = treeOf(shown(next).values(), app?.tree);
    if (!tree) return;
    const fixed = repairTrash(tree);
    if (fixed !== tree) {
      const keyed = placed(fixed, next);
      sync = { ...sync, outbox: enqueue(sync, changesBetween(next, keyed), newId) };
      next = keyed;
    }
    view = next;
    writeCache();
    if (app?.tree === fixed) return;
    const state = stateOf(fixed, app?.ui ?? initialState.ui);
    if (!state) {
      console.warn("ChloroFilOS: the synced workspace is invalid; not shown.");
      return;
    }
    deliver(state, before);
  };

  const scheduleRefresh = () => {
    if (refreshTimer !== undefined) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      refresh();
      channel.report();
    }, 30);
  };

  /** Something to send: queued mutations, or a lost workspace to recreate from the local tree. */
  const canPush = () =>
    !gone &&
    !inFlight &&
    transport.ready() &&
    !connection.offline() &&
    !connection.failure() &&
    (sync.outbox.length > 0 || replacing || (missing && app !== null));

  /**
   * The server has no workspace: it is created from the local tree, which holds every mutation
   * queued so far, then everything is pulled. Those mutations go; the ones queued during the PUT
   * stay, rebased on the pulled records, and are pushed next. They are marked sent first, so a
   * later edit is queued apart rather than coalesced into one that goes. If the workspace exists
   * meanwhile, the outbox is pushed as is.
   */
  const createDocument = async () => {
    if (!app) return;
    sync = { ...sync, outbox: sync.outbox.map((p) => (p.sent ? p : { ...p, sent: true })) };
    const inTree = new Set(sync.outbox.map((p) => p.mutationId));
    writeCache();
    const created = await transport.createDocument(app.tree);
    const outbox = created ? sync.outbox.filter((p) => !inTree.has(p.mutationId)) : sync.outbox;
    startOver({ shadow: new Map(), checkpoint: null, outbox });
    missing = false;
    await pullOnce();
    if (created) {
      const rebased = sync.outbox.map((p) => {
        const known = sync.shadow.get(p.record.id);
        return { ...p, baseRev: known?.rev ?? null, base: liveOf(known) };
      });
      sync = { ...sync, outbox: rebased };
    }
    connection.synced();
  };

  /**
   * An import with `features.import` (spec 06-persistence-sync §3.3): `POST …/import` of the local
   * tree; then the shadow, checkpoint and outbox (the import queued as mutations, for a reload
   * before it is sent) go, everything is pulled, and edits made meanwhile are queued against the
   * pulled records. No server document: it is created from the tree instead (`missing`). A 4xx
   * refusal is the status until the next save, which syncs by mutations.
   */
  const importTree = async () => {
    if (!app) return;
    let imported: boolean;
    try {
      imported = await transport.importWorkspace(app.tree);
    } catch (error) {
      if (!goneOf(error) && error instanceof ProblemError && !retried(error.problem.status)) {
        replacing = false;
        connection.fail(error.problem, true);
        return;
      }
      throw error;
    }
    replacing = false;
    if (!imported) {
      missing = true;
      return;
    }
    startOver(EMPTY_SYNC);
    await pullOnce();
    ingest(app, viewOf(sync));
    connection.synced();
  };

  /** Applies a push response (spec 06-persistence-sync §7.1 step 3); `before`: `revsBefore`. */
  const settled = (
    batch: readonly Pending[],
    body: unknown,
    before: ReadonlyMap<CardId, string | null>,
  ) => {
    const done = settle(sync, batch, outcomeOf(body), newId, before);
    sync = done.state;
    for (const [id, rev] of done.acked) {
      acked.set(id, [...(acked.get(id) ?? []), rev].slice(-ACKED_PER_CARD));
    }
    conflicts = withConflicts(conflicts, done.conflicts);
    for (const [id, values] of done.held) held.set(id, values);
    channel.notice(done.dropped, done.rejected);
  };

  /**
   * A push refused as a whole for its content (`refusedContent`; nothing of it was applied): the
   * mutations at fault are settled as `rejected` ones, so the others go next. They are the ones the
   * problem points at, or the only one sent; without either the next push sends half as many.
   */
  const settleRefused = (
    batch: readonly Pending[],
    problem: Problem,
    before: ReadonlyMap<CardId, string | null>,
  ) => {
    const named = pointedAt(problem, batch);
    const faulty = named.length > 0 ? named : batch.length === 1 ? batch : [];
    if (faulty.length === 0) {
      most = Math.ceil(batch.length / 2);
      return;
    }
    const rejected = faulty.map(({ mutationId }) => ({ mutationId, problem }));
    settled(batch, { rejected }, before);
  };

  /**
   * One batch in flight; retries reuse its `mutationId`s. After a refusal that halved it (`most`)
   * each push that lands may be twice as large again.
   */
  const push = async (): Promise<void> => {
    if (!canPush()) return;
    inFlight = true;
    channel.report();
    try {
      if (replacing) {
        await importTree();
      } else if (missing) {
        await createDocument();
      } else {
        const allowed = transport.limits().maxPushMutations ?? PUSH_BATCH;
        const ids = batchOf(sync.outbox, Math.min(allowed, most));
        const before = revsBefore(sync, ids);
        sync = {
          ...sync,
          outbox: sync.outbox.map((p) => (ids.has(p.mutationId) ? { ...p, sent: true } : p)),
        };
        const batch = sync.outbox.filter((p) => ids.has(p.mutationId));
        writeCache();
        const body = await transport
          .push(
            batch.map(({ mutationId, baseRev, record }) => ({
              mutationId,
              baseRev,
              record: mutationOf(record),
            })),
          )
          .catch(refusedContent);
        if (body === "missing") missing = true;
        else {
          if (body instanceof ProblemError) settleRefused(batch, body.problem, before);
          else {
            settled(batch, body, before);
            most = Math.min(PUSH_BATCH, most * 2);
          }
          connection.synced();
        }
      }
    } catch (error) {
      fail(error);
    } finally {
      inFlight = false;
    }
    refresh();
    channel.report();
    if (canPush()) void push();
    else void openStream();
  };

  /**
   * Spec 06-persistence-sync §7.1 steps 5–6: pull, then push; at L3 the stream is (re)opened from the
   * checkpoint.
   */
  const poll = async () => {
    if (gone) return;
    try {
      await pullOnce();
      connection.synced();
    } catch (error) {
      fail(error);
    }
    refresh();
    channel.report();
    void push();
    void openStream();
  };

  const reconnect = async () => {
    if (gone) return;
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

  /**
   * One stream event: a card record into the shadow, the event id as the checkpoint. A root
   * tombstone is not taken: the root goes only with its workspace, so the engine pulls at once
   * and the pull meets the 410 `workspace-gone` (spec 06-persistence-sync §9.6, decision 321).
   */
  const onCard = (data: string, id: string) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    const record = isPlainObject(parsed) ? parseRecord(parsed["data"]) : null;
    if (!record) return;
    if (record.id === ROOT_ID && isTombstone(record)) {
      void poll();
      return;
    }
    take([record]);
    streamed?.push(record);
    if (id && sync.checkpoint !== null) sync = { ...sync, checkpoint: id };
    scheduleRefresh();
  };

  /** `listening` read through a call: `stop` may run while the stream opens. */
  const stillListening = () => listening;

  /** Opens the stream (L3) while someone listens, online, with a workspace on the server. */
  const openStream = async () => {
    if (!transport.streams() || !listening || closeStream || opening) return;
    if (connection.offline() || missing || gone) return;
    opening = true;
    try {
      const close = await transport.openStream(sync.checkpoint, {
        card: onCard,
        reset: () => {
          resetSync();
          void poll();
        },
        error: () => {
          connection.goOffline();
          channel.report();
        },
      });
      if (stillListening()) closeStream = close;
      else close();
    } catch (error) {
      fail(error);
      channel.report();
    } finally {
      opening = false;
    }
  };

  /** "Keep mine": the held values re-queued against the server's current rev. */
  const keepMine = (id: CardId, values: HeldRecord) => {
    const record = view.get(id);
    if (!record) return;
    const { parentId, orderKey, ...fields } = values;
    let next: WireCard = { ...record, ...fields };
    if (orderKey !== undefined && parentId === record.parentId) next = { ...next, orderKey };
    else if (heldParentFits(id, record.parentId, parentId, (at) => view.get(at)?.parentId)) {
      const last = [...view.values()]
        .filter((r) => r.parentId === parentId)
        .reduce<
          string | null
        >((max, r) => (max === null || r.orderKey > max ? r.orderKey : max), null);
      next = { ...next, parentId, orderKey: keyBetween(last, null) };
    }
    sync = { ...sync, outbox: enqueue(sync, [next], newId) };
    refresh();
    void push();
  };

  /** A local state: its changes queued as mutations. */
  const save = (state: Persisted) => {
    if (gone || channel.hold(state)) return;
    connection.unstick();
    ingest(state, view);
    channel.report();
    void push();
  };

  return {
    channel,
    async load(capsError) {
      const records = await cache.read().catch(() => null);
      const cached = records ? cachedSync(records) : null;
      if (cached) {
        ({ state: sync, title } = cached);
        order = cached.image?.order ?? new Map();
      }
      mirror.seed(cached?.image ?? null);
      if (transport.ready()) {
        try {
          await pullOnce();
          connection.synced();
        } catch (error) {
          fail(error);
        }
      } else {
        connection.failed(capsError);
      }
      view = viewOf(sync);
      if (partial(view)) title = (await transport.workspaceTitle().catch(() => null)) ?? title;
      const tree = treeOf(shown(view).values());
      if (!tree) {
        channel.report();
        return null;
      }
      const fixed = repairTrash(tree);
      app = stateOf(fixed, cached?.ui);
      if (app && fixed !== tree) ingest(app, view);
      writeCache();
      channel.report();
      void push();
      return app;
    },
    save,
    replace(state) {
      replacing = transport.imports();
      save(state);
    },
    resolveConflict(id, keep) {
      conflicts = conflicts.filter((c) => c.id !== id);
      const values = held.get(id);
      held.delete(id);
      if (keep === "mine" && values) keepMine(id, values);
      channel.report();
    },
    tick() {
      if (!closeStream || connection.failure()) void (transport.ready() ? poll() : reconnect());
    },
    refresh: () => (transport.ready() ? poll() : reconnect()),
    async resync() {
      await pulling?.catch(() => undefined);
      if (gone) return;
      resetSync();
      await poll();
    },
    online: () => connection.retryNow(),
    start() {
      if (gone) return;
      listening = true;
      void openStream();
    },
    stop() {
      listening = false;
      clearTimeout(refreshTimer);
      refreshTimer = undefined;
      stopStream();
    },
    unsent: (id) => !sync.shadow.has(id) && sync.outbox.some((p) => p.record.id === id),
  };
}
