/**
 * The device cache of `HttpStorageAdapter` in IndexedDB (spec 06-persistence-sync §1.1, decision
 * 268): database `chlorofil-cache`, object store `records`, each record keyed `[scope, key]`, the
 * scope being the mode's cache key (`chlorofil:cache:<hash>:<ws>[:<principal>][:sync]`,
 * core/sync/cacheKey.ts). One transaction per write, its puts and deletes all or nothing. Without
 * IndexedDB (not a browser) the cache is in memory for the page. Browser module: nothing runs at
 * import time; the database opens on first use.
 */
import { type CacheStore, createMemoryCacheStore } from "../sync/cache";

const DB_NAME = "chlorofil-cache";
const STORE = "records";

let opening: Promise<IDBDatabase> | null = null;
/** The memory fallback's records, by scope. */
const memory = new Map<string, Map<string, unknown>>();

const hasIndexedDb = () => typeof indexedDB !== "undefined";

/** The open database; a failed open is tried again on the next use. */
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("IndexedDB did not open"));
  }).catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

/** Every key of `scope`: `[scope, <any string>]`. */
const range = (scope: string) => IDBKeyRange.bound([scope], [scope, []]);

/** Runs `fill` in a transaction; resolves with its result once the transaction completed. */
async function transact<T>(
  mode: IDBTransactionMode,
  fill: (store: IDBObjectStore) => () => T,
): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let result: () => T;
    try {
      result = fill(tx.objectStore(STORE));
    } catch (error) {
      tx.abort();
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    tx.oncomplete = () => resolve(result());
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    tx.commit();
  });
}

/** The cache of `scope()` (asked on each use: the principal is resolved after the adapter). */
export function createIdbCacheStore(scope: () => string): CacheStore {
  if (!hasIndexedDb()) {
    const store = () => {
      const key = scope();
      let records = memory.get(key);
      if (!records) memory.set(key, (records = new Map<string, unknown>()));
      return createMemoryCacheStore(records);
    };
    return {
      read: () => store().read(),
      exists: () => store().exists(),
      write: (batch) => store().write(batch),
    };
  }
  return {
    read: () =>
      transact("readonly", (store) => {
        const at = range(scope());
        const keys = store.getAllKeys(at);
        const values = store.getAll(at);
        return () => {
          const records = new Map<string, unknown>();
          keys.result.forEach((key, i) => {
            const name = Array.isArray(key) ? key[1] : undefined;
            if (typeof name === "string") records.set(name, values.result[i]);
          });
          return records;
        };
      }),
    exists: () =>
      transact("readonly", (store) => {
        const count = store.count(range(scope()));
        return () => count.result > 0;
      }),
    write: (batch) =>
      transact("readwrite", (store) => {
        const name = scope();
        if (batch.clear) store.delete(range(name));
        for (const key of batch.remove) store.delete([name, key]);
        for (const [key, value] of batch.put) store.put(value, [name, key]);
        return () => undefined;
      }),
  };
}

/** The scopes holding records whose name starts with `prefix` (`prefix` itself included). */
export async function cacheScopes(prefix: string): Promise<string[]> {
  if (!hasIndexedDb()) return [...memory.keys()].filter((scope) => scope.startsWith(prefix));
  const db = await database();
  return new Promise<string[]>((resolve, reject) => {
    const scopes: string[] = [];
    const tx = db.transaction(STORE, "readonly");
    const cursor = tx
      .objectStore(STORE)
      .openKeyCursor(IDBKeyRange.bound([prefix], [`${prefix}￿`], false, true));
    cursor.onsuccess = () => {
      const at = cursor.result;
      if (!at) return;
      const scope = Array.isArray(at.key) ? at.key[0] : undefined;
      if (typeof scope !== "string") {
        at.continue();
        return;
      }
      scopes.push(scope);
      at.continue([scope, []]);
    };
    tx.oncomplete = () => resolve(scopes);
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB read failed"));
  });
}

/** Deletes every record of `scopes`, in one transaction. */
export async function deleteCacheScopes(scopes: readonly string[]): Promise<void> {
  if (scopes.length === 0) return;
  if (!hasIndexedDb()) {
    for (const scope of scopes) memory.delete(scope);
    return;
  }
  await transact("readwrite", (store) => {
    for (const scope of scopes) store.delete(range(scope));
    return () => undefined;
  });
}
