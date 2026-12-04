/**
 * The sync engine's device cache as records (spec 06-persistence-sync §1.1, decision 268): one
 * record per shadow card (`s:<id>`), per outbox entry (`o:<mutationId>`, with its place in the
 * outbox), and the `checkpoint`, workspace `title` and this device's `ui`. A change writes only the
 * records it touched (`syncBatch`); `cachedSync` rebuilds the state from the records. Pure.
 */
import { isPlainObject } from "../jsonSchema";
import type { CardId } from "../model";
import type { CacheBatch } from "./cache";
import { parseRecord, type ServerRecord, type WireCard, type WireWrite, wireOf } from "./diff";
import type { Pending, SyncState } from "./outbox";

/** What the engine caches, as the cache mirror compares it between writes. */
export interface SyncImage {
  readonly checkpoint: string | null;
  readonly title: string | null;
  readonly ui: unknown;
  readonly shadow: ReadonlyMap<CardId, ServerRecord>;
  readonly outbox: readonly Pending[];
  /** Each outbox entry's place: `mutationId` → a number rising in outbox order (`outboxOrder`). */
  readonly order: ReadonlyMap<string, number>;
}

const SHADOW = "s:";
const OUTBOX = "o:";

/**
 * The places of `outbox`'s entries: an entry keeps its number from `order` while it still rises
 * in outbox order, else (new, or moved before an earlier one) takes the next number above every
 * number used, so a write renumbers only the entries that moved.
 */
export function outboxOrder(
  order: ReadonlyMap<string, number>,
  outbox: readonly Pending[],
): ReadonlyMap<string, number> {
  let top = 0;
  for (const at of order.values()) top = Math.max(top, at);
  let last = -Infinity;
  const next = new Map<string, number>();
  for (const p of outbox) {
    let at = order.get(p.mutationId);
    if (at === undefined || at <= last) at = ++top;
    next.set(p.mutationId, at);
    last = at;
  }
  return next;
}

/**
 * The batch from `prev` to `next`: records compared by identity (the engine never changes a
 * record in place). Without `prev`, every record after a `clear`.
 */
export function syncBatch(prev: SyncImage | null, next: SyncImage): CacheBatch {
  const put = new Map<string, unknown>();
  const remove = new Set<string>();
  if (prev?.checkpoint !== next.checkpoint) put.set("checkpoint", next.checkpoint);
  if (prev?.title !== next.title) put.set("title", next.title);
  if (!prev || prev.ui !== next.ui) put.set("ui", next.ui ?? null);
  if (prev?.shadow !== next.shadow) {
    for (const [id, record] of next.shadow) {
      if (prev?.shadow.get(id) !== record) put.set(SHADOW + id, record);
    }
    for (const id of prev?.shadow.keys() ?? []) {
      if (!next.shadow.has(id)) remove.add(SHADOW + id);
    }
  }
  if (prev?.outbox !== next.outbox || prev.order !== next.order) {
    const before = new Map(prev?.outbox.map((p) => [p.mutationId, p]));
    for (const p of next.outbox) {
      const at = next.order.get(p.mutationId);
      if (before.get(p.mutationId) !== p || prev?.order.get(p.mutationId) !== at) {
        put.set(OUTBOX + p.mutationId, { at, entry: p });
      }
    }
    for (const id of before.keys()) {
      if (!next.order.has(id)) remove.add(OUTBOX + id);
    }
  }
  return { clear: prev === null, put, remove };
}

/** A live card record without its rev (an outbox `base` or `record` from the cache). */
function cachedCard(raw: unknown): WireCard | null {
  const record = parseRecord(isPlainObject(raw) ? { ...raw, rev: "" } : raw);
  return record && !("deleted" in record) ? (wireOf(record) as WireCard) : null;
}

/** An outbox entry from the cache, or null when it is not one. */
function cachedPending(raw: unknown): Pending | null {
  if (!isPlainObject(raw) || typeof raw["mutationId"] !== "string") return null;
  const { mutationId, baseRev, base, record, sent } = raw;
  if (baseRev !== null && typeof baseRev !== "string") return null;
  const card: WireWrite | null =
    isPlainObject(record) && record["deleted"] === true && typeof record["id"] === "string"
      ? { id: record["id"], deleted: true }
      : cachedCard(record);
  if (!card) return null;
  return {
    mutationId,
    baseRev,
    base: cachedCard(base),
    record: card,
    ...(sent === true ? { sent: true as const } : {}),
  };
}

/** What the cache holds: the sync state, this device's `ui` and the workspace title. */
export interface CachedSync {
  readonly state: SyncState;
  readonly ui: unknown;
  readonly title: string | null;
  /** The image the records are; null when some record was unreadable (rewritten whole). */
  readonly image: SyncImage | null;
}

/** The cached sync state of `records`, or null when there is none. */
export function cachedSync(records: ReadonlyMap<string, unknown>): CachedSync | null {
  if (records.size === 0) return null;
  const shadow = new Map<CardId, ServerRecord>();
  const placed: { at: number; entry: Pending }[] = [];
  let unreadable = false;
  for (const [key, value] of records) {
    if (key.startsWith(SHADOW)) {
      const record = parseRecord(value);
      if (record) shadow.set(record.id, record);
      else unreadable = true;
    } else if (key.startsWith(OUTBOX)) {
      const at = isPlainObject(value) ? value["at"] : undefined;
      const entry = isPlainObject(value) ? cachedPending(value["entry"]) : null;
      if (entry && typeof at === "number") placed.push({ at, entry });
      else unreadable = true;
    }
  }
  placed.sort((a, b) => a.at - b.at);
  const outbox = placed.map((p) => p.entry);
  const order = new Map(placed.map((p) => [p.entry.mutationId, p.at]));
  const checkpoint = records.get("checkpoint");
  const title = records.get("title");
  const state: SyncState = {
    shadow,
    checkpoint: typeof checkpoint === "string" ? checkpoint : null,
    outbox,
  };
  const ui = records.get("ui");
  const named = typeof title === "string" ? title : null;
  const image: SyncImage = { ...state, title: named, ui, order };
  return { state, ui, title: named, image: unreadable ? null : image };
}
