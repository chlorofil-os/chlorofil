/**
 * The device cache of `HttpStorageAdapter` as records (spec 06-persistence-sync §1.1, decision
 * 268): a `CacheStore` holds one mode's records by key (IndexedDB in the browser,
 * core/browser/cacheDb.ts), and a `CacheMirror` writes only what changed between two images of the
 * mode's state, the changes of one turn in one batch, one batch in flight at a time. A failed write
 * is reported (`failed`) and the next image is written whole. Pure: no I/O of its own, no browser
 * globals.
 */

/**
 * One write: the puts and deletes by record key, all or nothing; `clear` deletes every record of
 * the cache first.
 */
export interface CacheBatch {
  readonly clear: boolean;
  readonly put: ReadonlyMap<string, unknown>;
  readonly remove: ReadonlySet<string>;
}

/** Where a mode keeps its device cache (spec 06-persistence-sync §1.1). */
export interface CacheStore {
  /** Every record by key; empty when there is none. Rejects when the cache cannot be read. */
  readonly read: () => Promise<ReadonlyMap<string, unknown>>;
  /** Whether the cache holds any record. Rejects when it cannot be read. */
  readonly exists: () => Promise<boolean>;
  /** Applies `batch` in one transaction; rejects when it was not written. */
  readonly write: (batch: CacheBatch) => Promise<void>;
}

/** A `CacheStore` in memory over `records` (tests; a page without IndexedDB). */
export function createMemoryCacheStore(records = new Map<string, unknown>()): CacheStore {
  return {
    read: () => Promise.resolve(new Map(records)),
    exists: () => Promise.resolve(records.size > 0),
    write(batch) {
      if (batch.clear) records.clear();
      for (const key of batch.remove) records.delete(key);
      for (const [key, value] of batch.put) records.set(key, value);
      return Promise.resolve();
    },
  };
}

export interface CacheMirror<T> {
  /** What the cache holds now (as read on load); null = unknown, the next image is written whole. */
  readonly seed: (image: T | null) => void;
  /** Writes what changed from the last image to `next`. */
  readonly sync: (next: T) => void;
  /** Whether the last write failed (none succeeded since). */
  readonly failed: () => boolean;
  /** Resolves once every queued write settled. */
  readonly settled: () => Promise<void>;
}

/** A batch being gathered. */
interface Gathered {
  clear: boolean;
  readonly put: Map<string, unknown>;
  readonly remove: Set<string>;
}

/**
 * The mirror of a mode's images in `store`: `diff(prev, next)` is the batch from `prev` to `next`
 * (`prev` null: `clear` and every record). `onFailed` runs when `failed()` changes. The batches of
 * one turn are merged and written together; a failure drops what was queued meanwhile (it was
 * diffed against the write that failed) and the next `sync` writes the image whole.
 */
export function createCacheMirror<T>(
  store: CacheStore,
  diff: (prev: T | null, next: T) => CacheBatch,
  onFailed: () => void,
): CacheMirror<T> {
  let written: T | null = null;
  let gathered: Gathered | null = null;
  let running: Promise<void> | null = null;
  let scheduled = false;
  let failure = false;

  const merge = (batch: CacheBatch) => {
    if (!gathered || batch.clear) {
      gathered = { clear: batch.clear, put: new Map(), remove: new Set() };
    }
    for (const key of batch.remove) {
      gathered.put.delete(key);
      gathered.remove.add(key);
    }
    for (const [key, value] of batch.put) {
      gathered.remove.delete(key);
      gathered.put.set(key, value);
    }
  };

  const report = (failed: boolean, error?: unknown) => {
    if (failed === failure) return;
    failure = failed;
    if (failed) console.warn("ChloroFilOS: the sync cache could not be written.", error);
    onFailed();
  };

  const flush = (): void => {
    scheduled = false;
    if (running || !gathered) return;
    const batch = gathered;
    gathered = null;
    const empty = !batch.clear && batch.put.size === 0 && batch.remove.size === 0;
    if (empty) return;
    running = store
      .write(batch)
      .then(
        () => report(false),
        (error: unknown) => {
          written = null;
          gathered = null;
          report(true, error);
        },
      )
      .finally(() => {
        running = null;
        flush();
      });
  };

  return {
    seed(image) {
      written = image;
    },
    sync(next) {
      merge(diff(written, next));
      written = next;
      if (scheduled) return;
      scheduled = true;
      void Promise.resolve().then(flush);
    },
    failed: () => failure,
    async settled() {
      while (running || scheduled || gathered) {
        await (running ?? Promise.resolve());
        if (!running && !scheduled && gathered) flush();
      }
    },
  };
}
