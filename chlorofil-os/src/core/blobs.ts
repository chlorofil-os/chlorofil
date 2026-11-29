/**
 * Attachments (spec 06-persistence-sync §10, decision 164): the `BlobInfo` a card's data holds for
 * bytes stored at contract level L5, the blob store the tools reach while a backend advertises
 * it, the blobs a workspace's cards hold (a type's `blobs`), the blobs no card and no undo entry
 * holds any more (decision 200: after a purge, or once undo entries leave the history), and the
 * refusals of an upload. Pure apart from the removals; the HTTP side is core/browser/blobs.ts.
 */
import type { AuditEntry, AuditLog } from "./audit";
import { isPlainObject } from "./jsonSchema";
import type { CardId, CardNode } from "./model";
import { dataValid, getCardType } from "./registry";
import { refuse, type Refusal } from "./refusal";
import type { DeletedCard } from "./trash";

/** Bytes stored by the backend (`POST …/blobs`): its server id, MIME type and size in bytes. */
export interface BlobInfo {
  readonly id: string;
  readonly mime: string;
  readonly size: number;
}

/** Whether `value` is a `BlobInfo`: a non-empty id, a MIME string and a whole size ≥ 0. */
export function isBlobInfo(value: unknown): value is BlobInfo {
  if (!isPlainObject(value)) return false;
  const { id, mime, size } = value;
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= 128 &&
    typeof mime === "string" &&
    mime.length <= 255 &&
    typeof size === "number" &&
    Number.isInteger(size) &&
    size >= 0
  );
}

/**
 * The backend's blob store as the tools see it (level L5): whether it is advertised now, its
 * `limits.maxBlobBytes`, and the removal of a blob (one already gone counts as removed).
 */
export interface BlobStore {
  readonly available: () => boolean;
  readonly maxBytes: () => number | undefined;
  readonly remove: (id: string) => Promise<void>;
}

/** A type created from an uploaded file (its `fromFile`) while no blob store is advertised. */
export const BLOBS_UNAVAILABLE = refuse("blobsUnavailable", "File storage is not available");

/** `size` bytes in words: "512 bytes", "1.5 KB", "5 MB", "2 GB" (1 KB = 1024 bytes). */
export function formatBytes(size: number): string {
  const units = ["KB", "MB", "GB", "TB"];
  if (size < 1024) return size === 1 ? "1 byte" : `${size} bytes`;
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ${units[unit]}`;
}

/** A file over `limits.maxBlobBytes`: `{ max }` the limit in bytes, `limit` it in words. */
export function fileTooLarge(max: number): Refusal {
  const limit = formatBytes(max);
  return refuse("fileTooLarge", `Files may be at most ${limit}`, { max, limit });
}

/**
 * The blobs `card` (a node or an undo entry's snapshot) holds by its type's `blobs` (none for an
 * unknown type or invalid data).
 */
export function blobsOf(card: {
  readonly type: string;
  readonly data: unknown;
}): readonly BlobInfo[] {
  const def = getCardType(card.type);
  if (!def?.blobs || !dataValid(def, card.data)) return [];
  return def.blobs(card.data).filter(isBlobInfo);
}

/** The ids of the blobs every card of `tree` holds, bins included. */
export function blobRefs(tree: CardNode): Set<string> {
  const ids = new Set<string>();
  const walk = (node: CardNode) => {
    for (const blob of blobsOf(node)) ids.add(blob.id);
    node.children.forEach(walk);
  };
  walk(tree);
  return ids;
}

const NONE: ReadonlySet<CardId> = new Set();

/**
 * The ids of the blobs the snapshots (`before` and `after`) of `entries` hold, skipping those of
 * the cards in `gone` (deleted for good: no undo or history restore brings them back).
 */
export function historyBlobRefs(
  entries: readonly AuditEntry[],
  gone: ReadonlySet<CardId> = NONE,
): Set<string> {
  const ids = new Set<string>();
  for (const entry of entries) {
    for (const snapshot of [...entry.before, ...entry.after]) {
      if (gone.has(snapshot.id)) continue;
      for (const blob of blobsOf(snapshot)) ids.add(blob.id);
    }
  }
  return ids;
}

/**
 * The orphans among `candidates` (decision 200): the blob ids no card of `tree` (live, binned or
 * archived) holds and no snapshot of the undo history `entries` holds, apart from snapshots of the
 * cards in `gone`; each once, in `candidates` order.
 */
export function orphanBlobIds(
  candidates: Iterable<string>,
  tree: CardNode,
  entries: readonly AuditEntry[],
  gone: ReadonlySet<CardId> = NONE,
): string[] {
  const wanted = new Set(candidates);
  if (wanted.size === 0) return [];
  const live = blobRefs(tree);
  const held = historyBlobRefs(entries, gone);
  return [...wanted].filter((id) => !live.has(id) && !held.has(id));
}

/**
 * The blob ids a purge of `cards` orphans (spec 06-persistence-sync §10, decision 200): those the
 * permanently deleted cards held, and those the undo history `entries` recorded for them (the
 * file a Replace swapped out), that no card of `after` (the tree once they are gone) and no
 * other card's snapshot in `entries` still holds; a copy keeps its blob alive.
 */
export function orphanedBlobs(
  cards: readonly DeletedCard[],
  after: CardNode,
  entries: readonly AuditEntry[] = [],
): string[] {
  const gone = new Set(cards.map(({ node }) => node.id));
  const held = cards.flatMap(({ node }) => blobsOf(node).map((b) => b.id));
  const recorded = entries
    .flatMap((entry) => [...entry.before, ...entry.after])
    .filter((snapshot) => gone.has(snapshot.id))
    .flatMap((snapshot) => blobsOf(snapshot).map((b) => b.id));
  return orphanBlobIds([...held, ...recorded], after, entries, gone);
}

/**
 * Removes from the blob store the blobs undo entries leaving `log` orphan (decision 200): when an
 * entry falls out of the history (its cap, or a coalesced `setData` replacing it) or the history
 * is cleared, the blobs its snapshots held that no card of `tree()` and no remaining entry holds.
 * Returns unsubscribe.
 */
export function collectHistoryOrphans(
  log: AuditLog,
  tree: () => CardNode,
  store: () => BlobStore | undefined,
): () => void {
  let previous = log.getEntries();
  return log.subscribe(() => {
    const next = log.getEntries();
    const kept = new Set(next);
    const left = previous.filter((entry) => !kept.has(entry));
    previous = next;
    if (left.length === 0) return;
    const candidates = historyBlobRefs(left);
    if (candidates.size === 0) return;
    removeBlobs(store(), orphanBlobIds(candidates, tree(), next));
  });
}

/** Removes `ids` from `store`; a failure is logged, never thrown (the delete stands). */
export function removeBlobs(store: BlobStore | undefined, ids: readonly string[]): void {
  if (!store) return;
  for (const id of ids) {
    store.remove(id).catch((error: unknown) => {
      console.warn(`ChloroFilOS: blob ${id} not removed.`, error);
    });
  }
}
