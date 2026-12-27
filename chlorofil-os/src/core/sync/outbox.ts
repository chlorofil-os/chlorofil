/**
 * The sync-mode outbox and shadow (spec 06-persistence-sync §7), pure: no I/O, no browser globals.
 * The shadow is the last server-acknowledged record of each card; the outbox the local mutations
 * not yet applied by the server, coalesced per card until sent. What the client shows is the shadow
 * with the outbox applied on top (`viewOf`).
 */
import { jsonEqual } from "../jsonSchema";
import { type CardId, ROOT_ID, type SyncConflict } from "../model";
import {
  isTombstone,
  sameRecord,
  type ServerRecord,
  type WireCard,
  type WireWrite,
  wireOf,
} from "./diff";
import { MERGE_FIELDS } from "./merge";

/** One mutation (contract `Mutation`) plus what the client needs to merge its conflict. */
export interface Pending {
  readonly mutationId: string;
  /** The server rev the change started from; null for a create. */
  readonly baseRev: string | null;
  /** The record at `baseRev`: the base of the three-way merge (spec 06-persistence-sync §7). */
  readonly base: WireCard | null;
  readonly record: WireWrite;
  /** Sent at least once: never coalesced again, retried with the same `mutationId`. */
  readonly sent?: true;
}

export interface SyncState {
  readonly shadow: ReadonlyMap<CardId, ServerRecord>;
  /** Position in the server's change feed; null = pull everything. */
  readonly checkpoint: string | null;
  readonly outbox: readonly Pending[];
}

export const EMPTY_SYNC: SyncState = { shadow: new Map(), checkpoint: null, outbox: [] };

/** A local change the server's state overrode, for the notice (spec 06-persistence-sync §7). */
export interface SyncNotice {
  readonly id: CardId;
  readonly title: string;
}

/**
 * A mutation the server refused (spec 06-persistence-sync §7 `rejected`): the Problem's slug and
 * title.
 */
export interface SyncRejection extends SyncNotice {
  readonly code: string;
  readonly message: string;
}

/** A card's losing local values, by record field (`parentId` and `orderKey` for `place`). */
export type HeldRecord = Partial<Omit<WireCard, "id" | "type">>;

/** A parsed push response (contract `PushResponse`). */
export interface PushOutcome {
  readonly applied: readonly {
    readonly mutationId: string;
    readonly rev: string;
    readonly alsoDeleted?: readonly CardId[];
  }[];
  readonly conflicts: readonly {
    readonly mutationId: string;
    readonly current: ServerRecord | null;
  }[];
  readonly rejected: readonly {
    readonly mutationId: string;
    readonly problem: { readonly type: string; readonly title: string };
  }[];
}

export interface Settled {
  readonly state: SyncState;
  readonly conflicts: readonly SyncConflict[];
  readonly held: ReadonlyMap<CardId, HeldRecord>;
  readonly dropped: readonly SyncNotice[];
  readonly rejected: readonly SyncRejection[];
  /** `[id, rev]` the server applied: their echoes are skipped (`receive`). */
  readonly acked: readonly (readonly [CardId, string])[];
}

/** The live card of a server record, without its rev; null for a tombstone or nothing. */
export function liveOf(record: ServerRecord | undefined): WireCard | null {
  if (!record || isTombstone(record)) return null;
  return wireOf(record) as WireCard;
}

/** Whether `next` puts the card elsewhere than `queued` does, or deletes it. */
const relocates = (queued: WireWrite, next: WireWrite): boolean =>
  isTombstone(next) || isTombstone(queued) || queued.parentId !== next.parentId;

/**
 * Moves the unsent mutation at `at` to the end of `outbox`, then the unsent ones that put a card
 * inside that card, and so on down: a parent still goes before its children.
 */
function moveLast(outbox: Pending[], at: number): void {
  const [moved] = outbox.splice(at, 1);
  if (!moved) return;
  outbox.push(moved);
  if (isTombstone(moved.record)) return;
  const inside = outbox.filter(
    (p) => !p.sent && !isTombstone(p.record) && p.record.parentId === moved.record.id,
  );
  for (const p of inside) moveLast(outbox, outbox.indexOf(p));
}

/**
 * Removes the unsent create at `at` with what is queued inside the card: a create goes too, a card
 * the server has (`reached`), moved there, is deleted instead.
 */
function dropCreate(outbox: Pending[], at: number, reached: (id: CardId) => boolean): void {
  const [create] = outbox.splice(at, 1);
  if (!create) return;
  const inside = outbox.filter(
    (p) => !p.sent && !isTombstone(p.record) && p.record.parentId === create.record.id,
  );
  for (const p of inside) {
    const { id } = p.record;
    if (reached(id)) {
      outbox.splice(outbox.indexOf(p), 1);
      outbox.push({ ...p, record: { id, deleted: true } });
    } else dropCreate(outbox, outbox.indexOf(p), reached);
  }
}

/**
 * The outbox with `writes` (core/sync/diff.ts `changesBetween`) appended. A card with an unsent
 * mutation coalesces into it (latest record, first `baseRev`), in its place unless the change
 * moves or deletes the card: that goes last, after what it depends on (the create of its new
 * parent, the moves out of a deleted card). Deleting a card the server never had removes its
 * create and those inside it.
 */
export function enqueue(
  state: SyncState,
  writes: readonly WireWrite[],
  newId: () => string,
): Pending[] {
  const outbox = [...state.outbox];
  const reachedBy = (id: CardId) =>
    state.shadow.has(id) || outbox.some((p) => p.sent && p.record.id === id);
  for (const record of writes) {
    const known = state.shadow.get(record.id);
    const reached = reachedBy(record.id);
    const at = outbox.findIndex((p) => !p.sent && p.record.id === record.id);
    const queued = outbox[at];
    if (queued) {
      if (isTombstone(record) && !reached) dropCreate(outbox, at, reachedBy);
      else {
        outbox[at] = { ...queued, record };
        if (relocates(queued.record, record)) moveLast(outbox, at);
      }
      continue;
    }
    if (isTombstone(record) && !reached) continue;
    outbox.push({ mutationId: newId(), baseRev: known?.rev ?? null, base: liveOf(known), record });
  }
  return outbox;
}

/**
 * Pulled or streamed records into the shadow (spec 06-persistence-sync §7 step 4). A record with
 * the shadow's rev, or one the client's own push produced while the shadow holds another of its own
 * (a late echo), is skipped. Unsent edits of cards now deleted are dropped (delete wins) and
 * listed.
 */
export function receive(
  state: SyncState,
  records: readonly ServerRecord[],
  own: (id: CardId, rev: string) => boolean,
): { state: SyncState; changed: boolean; dropped: SyncNotice[] } {
  const shadow = new Map(state.shadow);
  let changed = false;
  for (const record of records) {
    const known = shadow.get(record.id);
    if (known?.rev === record.rev) continue;
    if (known && own(record.id, record.rev) && own(record.id, known.rev)) continue;
    shadow.set(record.id, record);
    changed = true;
  }
  const dropped: SyncNotice[] = [];
  const outbox = state.outbox.filter((p) => {
    const known = shadow.get(p.record.id);
    if (p.sent || !known || !isTombstone(known)) return true;
    if (!isTombstone(p.record)) dropped.push({ id: p.record.id, title: p.record.title });
    return false;
  });
  changed ||= outbox.length !== state.outbox.length;
  return { state: { ...state, shadow, outbox }, changed, dropped };
}

/**
 * Three-way merge of one card (spec 06-persistence-sync §7): per field over `MERGE_FIELDS` (the
 * document-mode merge's list, merge.ts), and `place` = (parentId, orderKey) as one. Changed on one
 * side → that side; on both to different values → the server's, listed in `fields` with the local
 * value held for "Keep mine". `base` null: every difference is a conflict.
 */
export function mergeRecord(
  base: WireCard | null,
  local: WireCard,
  current: WireCard,
): { record: WireCard; fields: string[]; held: HeldRecord } {
  const out: Record<string, unknown> = { ...current };
  const held: Record<string, unknown> = {};
  const fields: string[] = [];
  const pick = (name: string, l: unknown, c: unknown, b: unknown): boolean => {
    if (jsonEqual(l, c) || (base && jsonEqual(l, b))) return false;
    if (base && jsonEqual(c, b)) return true;
    fields.push(name);
    return false;
  };
  for (const field of MERGE_FIELDS) {
    if (pick(field, local[field], current[field], base?.[field])) out[field] = local[field];
    else if (fields.at(-1) === field) held[field] = local[field];
  }
  const place = (r: WireCard | null) => (r ? [r.parentId, r.orderKey] : undefined);
  if (pick("place", place(local), place(current), place(base))) {
    out["parentId"] = local.parentId;
    out["orderKey"] = local.orderKey;
  } else if (fields.at(-1) === "place") {
    held["parentId"] = local.parentId;
    held["orderKey"] = local.orderKey;
  }
  if (out["binned"] === undefined) delete out["binned"];
  if (out["tile"] === undefined) delete out["tile"];
  return { record: out as unknown as WireCard, fields, held };
}

/** The slug of a Problem type (`urn:chlorofil:problem:<slug>`). */
const slugOf = (type: string) => type.slice(type.lastIndexOf(":") + 1);

/**
 * A push response applied (spec 06-persistence-sync §7 step 3). `applied` → the shadow takes the
 * record with its new rev, `alsoDeleted` become tombstones, later mutations of the card start from
 * that rev. `conflicts` → the shadow takes `current`; a deleted `current` drops the local edit
 * (listed); otherwise the latest local record is merged and re-queued against `current.rev` when it
 * still differs. `rejected` → the card's mutations are dropped (with the creates queued under a
 * rejected create) and the card shows the shadow again. Mutations the response does not mention
 * stay queued. A record that reached the shadow since the push was first sent (`before` = each
 * card's rev then) at another rev than the response's is kept: it is newer, or the feed brings
 * what is.
 */
export function settle(
  state: SyncState,
  sent: readonly Pending[],
  outcome: PushOutcome,
  newId: () => string,
  before?: ReadonlyMap<CardId, string | null>,
): Settled {
  const arrived = (id: CardId, rev: string | undefined): ServerRecord | undefined => {
    const known = state.shadow.get(id);
    return before && known && known.rev !== rev && known.rev !== before.get(id) ? known : undefined;
  };
  const byId = new Map(sent.map((p) => [p.mutationId, p]));
  const answered = new Set([
    ...outcome.applied.map((a) => a.mutationId),
    ...outcome.conflicts.map((c) => c.mutationId),
    ...outcome.rejected.map((r) => r.mutationId),
  ]);
  const shadow = new Map(state.shadow);
  let outbox = state.outbox.filter((p) => !answered.has(p.mutationId));
  const conflicts: SyncConflict[] = [];
  const held = new Map<CardId, HeldRecord>();
  const dropped: SyncNotice[] = [];
  const rejected: SyncRejection[] = [];
  const acked: [CardId, string][] = [];

  for (const a of outcome.applied) {
    const m = byId.get(a.mutationId);
    if (!m) continue;
    const id = m.record.id;
    const record: ServerRecord = { ...wireOf(m.record), rev: a.rev };
    shadow.set(id, arrived(id, a.rev) ?? record);
    for (const gone of a.alsoDeleted ?? []) shadow.set(gone, { id: gone, deleted: true, rev: "" });
    const base = liveOf(record);
    outbox = outbox.map((p) => (p.record.id === id ? { ...p, baseRev: a.rev, base } : p));
    acked.push([id, a.rev]);
  }

  for (const c of outcome.conflicts) {
    const m = byId.get(c.mutationId);
    if (!m) continue;
    const id = m.record.id;
    const current = arrived(id, c.current?.rev) ?? c.current;
    shadow.set(id, current ?? { id, deleted: true, rev: "" });
    const local = outbox.filter((p) => p.record.id === id).at(-1)?.record ?? m.record;
    outbox = outbox.filter((p) => p.record.id !== id);
    const live = liveOf(current ?? undefined);
    if (!current || !live) {
      if (!isTombstone(local)) dropped.push({ id, title: local.title });
      continue;
    }
    const requeue = (record: WireWrite) =>
      outbox.push({ mutationId: newId(), baseRev: current.rev, base: live, record });
    if (isTombstone(local)) {
      requeue(local);
      continue;
    }
    const merged = mergeRecord(m.base, local, live);
    if (merged.fields.length > 0) {
      conflicts.push({ id, title: live.title, fields: merged.fields });
      held.set(id, merged.held);
    }
    if (!sameRecord(merged.record, live)) requeue(merged.record);
  }

  const refused = new Set<CardId>();
  for (const r of outcome.rejected) {
    const m = byId.get(r.mutationId);
    if (!m) continue;
    const id = m.record.id;
    const known = liveOf(shadow.get(id));
    const title = isTombstone(m.record) ? (known?.title ?? "") : m.record.title;
    rejected.push({ id, title, code: slugOf(r.problem.type), message: r.problem.title });
    if (!known) refused.add(id);
    outbox = outbox.filter((p) => p.record.id !== id);
  }
  for (let size = -1; refused.size !== size; ) {
    size = refused.size;
    outbox = outbox.filter((p) => {
      if (p.baseRev !== null || isTombstone(p.record) || p.record.parentId === null) return true;
      if (!refused.has(p.record.parentId)) return true;
      refused.add(p.record.id);
      return false;
    });
  }

  return {
    state: { ...state, shadow, outbox },
    conflicts,
    held,
    dropped,
    rejected,
    acked,
  };
}

/** Ids reachable from the root through `records`' parent links. */
function reachable(records: ReadonlyMap<CardId, WireCard>): Set<CardId> {
  const children = new Map<CardId, CardId[]>();
  for (const r of records.values()) {
    if (r.parentId === null) continue;
    const list = children.get(r.parentId);
    if (list) list.push(r.id);
    else children.set(r.parentId, [r.id]);
  }
  const seen = new Set<CardId>();
  const stack: CardId[] = records.has(ROOT_ID) ? [ROOT_ID] : [];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return seen;
}

/**
 * What the client shows (spec 06-persistence-sync §7 `rebase`): the shadow's live records with the
 * outbox applied. An edit of a card the server deleted is not applied (delete wins). A local move
 * that leaves a card unreachable (a cycle with a move from elsewhere) shows the card at its server
 * place until the push settles it; cards whose parent is gone are left for `treeOf` to drop.
 */
export function viewOf(state: SyncState): Map<CardId, WireCard> {
  const view = new Map<CardId, WireCard>();
  for (const record of state.shadow.values()) {
    const live = liveOf(record);
    if (live) view.set(record.id, live);
  }
  for (const { record } of state.outbox) {
    if (isTombstone(record)) view.delete(record.id);
    else if (!state.shadow.get(record.id) || liveOf(state.shadow.get(record.id))) {
      view.set(record.id, record);
    }
  }
  for (let changed = true; changed; ) {
    changed = false;
    const seen = reachable(view);
    for (const record of view.values()) {
      if (seen.has(record.id)) continue;
      const known = liveOf(state.shadow.get(record.id));
      if (!known || (known.parentId === record.parentId && known.orderKey === record.orderKey)) {
        continue;
      }
      view.set(record.id, { ...record, parentId: known.parentId, orderKey: known.orderKey });
      changed = true;
    }
  }
  return view;
}
