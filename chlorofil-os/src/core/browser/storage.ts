/**
 * Storage adapter and the debounced persistence loop (spec 06-persistence-sync §1.1). Browser
 * module: nothing runs at import time; each function takes the store (or adapter) and returns a
 * disposer. The workspace is stored as-is under one key (0.x: no migrations).
 */
import { type AuditEntry, type AuditLog, mergeEntries, parseAuditLog } from "../audit";
import { adoptDocked } from "../dock";
import {
  type CardId,
  SAVED_STATUS,
  type SyncStatus,
  type WorkspaceState,
  persistedUi,
  samePersistedUi,
} from "../model";
import { isOversize, serialisedSize } from "../persistedSize";
import { messageOf } from "../refusal";
import { parseWorkspace } from "../validate";
import { initialState, type WorkspaceStore } from "../workspace";
import type { BackendServices } from "./services";
import type { ShareApi } from "./shareClient";

/** The workspace's persisted fields. */
export type PersistedState = Pick<WorkspaceState, "tree" | "ui">;

export interface StorageAdapter {
  /** Null = nothing (valid) stored. */
  load(): Promise<PersistedState | null>;
  /**
   * Resolves once the state is accepted: written, or queued by an adapter that reports the write's
   * outcome through `onStatus` (a refusal shows in the status, not here). Rejects when the state
   * cannot be accepted.
   */
  save(state: PersistedState): Promise<void>;
  /**
   * Saves a state that replaces the whole workspace (an import); absent = the persistence loop
   * saves it as any other change.
   */
  replace?(state: PersistedState): Promise<void>;
  /** External changes. */
  subscribe?(listener: (state: PersistedState) => void): () => void;
  /**
   * Absent (the local adapter): the persistence loop reports `saved` or `error` from `save` itself.
   */
  onStatus?(listener: (status: SyncStatus) => void): () => void;
  /** "Keep mine" or "Keep theirs" for a listed conflict. */
  resolveConflict?(id: CardId, keep: "mine" | "theirs"): void;
  /**
   * False stops the live connection (stream, poll, role re-checks) while saves are still pushed;
   * true reconnects and pulls, resolving once that pull is done. Absent (the local adapter, whose
   * `storage` event costs nothing): always live.
   */
  setLive?(live: boolean): Promise<void>;
  /**
   * Grants and link tokens (spec 06-persistence-sync §9.3): `HttpStorageAdapter` only, active at
   * L4.
   */
  readonly share?: ShareApi;
  /** Identity, people, activity and notifications; a backend adapter only. */
  readonly services?: BackendServices;
}

/** Runs `fn` synchronously; a throw becomes the rejection. */
function attempt<T>(fn: () => T): Promise<T> {
  return new Promise((resolve) => resolve(fn()));
}

/**
 * What `key` holds as `parse` reads it: `none` when nothing is stored, an error message when it is
 * not valid. Throws when storage itself cannot be read.
 */
function readItem<T>(key: string, none: T, parse: (value: unknown) => T | string): T | string {
  const raw = localStorage.getItem(key);
  if (raw === null) return none;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return messageOf(error);
  }
  return parse(value);
}

/**
 * localStorage adapter for the workspace stored under `key`. `load` resolves null when nothing is
 * stored or the payload is invalid; it rejects only when storage itself cannot be read (disabled,
 * SecurityError). `save` writes synchronously before its promise settles, so a flush from
 * `pagehide` completes before the page goes away.
 */
export function createLocalStorageAdapter(key: string): StorageAdapter {
  const readStored = () =>
    readItem<PersistedState | null>(key, null, (value) => {
      const result = parseWorkspace(value);
      return result.ok ? result.state : result.error;
    });

  return {
    load() {
      return attempt(() => {
        const state = readStored();
        if (typeof state !== "string") return state;
        console.warn(`ChloroFilOS: stored workspace is invalid (${state}); starting fresh.`);
        return null;
      });
    },
    save(state) {
      return attempt(() => localStorage.setItem(key, JSON.stringify(state)));
    },
    subscribe(listener) {
      /**
       * Fired only in other tabs of the same origin. Events are queued, so it applies what is
       * stored now, never a stale value. An invalid write from elsewhere is ignored; this tab's
       * next save replaces it.
       */
      const onStorage = (e: StorageEvent) => {
        if (e.storageArea !== localStorage || e.key !== key || e.newValue === null) return;
        let state: PersistedState | string | null;
        try {
          state = readStored();
        } catch {
          return;
        }
        if (state !== null && typeof state !== "string") listener(state);
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    },
  };
}

/** Where the audit log is kept. Synchronous, like the localStorage it wraps. */
export interface AuditStorage {
  /** The stored log, oldest first; [] when nothing (valid) is stored. Throws if unreadable. */
  load(): readonly AuditEntry[];
  /** Stores `entries` merged with what another tab of this device stored. Throws on failure. */
  save(entries: readonly AuditEntry[]): void;
  /** Removes the stored log (the workspace it described was discarded). Throws on failure. */
  clear(): void;
}

/**
 * localStorage-backed audit storage. A function `key` is asked on each access: a backend
 * workspace's key depends on the principal resolved on load.
 */
export function createLocalAuditStorage(key: string | (() => string)): AuditStorage {
  const keyNow = typeof key === "string" ? () => key : key;
  const read = () => readItem<readonly AuditEntry[]>(keyNow(), [], parseAuditLog);
  return {
    load() {
      const entries = read();
      if (typeof entries !== "string") return entries;
      console.warn(`ChloroFilOS: stored audit log is invalid (${entries}); starting empty.`);
      return [];
    },
    save(entries) {
      const stored = read();
      const merged = typeof stored === "string" ? entries : mergeEntries(stored, entries);
      localStorage.setItem(keyNow(), JSON.stringify(merged));
    },
    clear() {
      localStorage.removeItem(keyNow());
    },
  };
}

export interface LoadResult {
  readonly state: WorkspaceState;
  /** Storage could not be read: run with the initial workspace and the save-failure banner. */
  readonly unavailable: boolean;
  /** The initial workspace is used (nothing valid stored, or unreadable): history is void. */
  readonly fresh: boolean;
}

/** The initial workspace when nothing valid is stored or storage cannot be read (`unavailable`). */
export async function loadWorkspace(adapter: StorageAdapter): Promise<LoadResult> {
  try {
    const stored = await adapter.load();
    const state = stored ? adoptDocked(stored) : initialState;
    return { state, unavailable: false, fresh: stored === null };
  } catch {
    return { state: initialState, unavailable: true, fresh: true };
  }
}

export const SAVE_ERROR_MESSAGE = "Not saved — storage full or unavailable. Export your workspace.";

export interface Persistence {
  /**
   * Saves pending changes now (before import, export, or applying external state). The save starts
   * synchronously; resolves true only when there were pending changes and the save succeeded.
   */
  readonly flush: () => Promise<boolean>;
  /** The adapter's conflict resolution; does nothing with an adapter without conflicts. */
  readonly resolveConflict: (id: CardId, keep: "mine" | "theirs") => void;
  /**
   * The workspace was replaced (an import): the audit log is emptied, in memory and in storage, so
   * undo cannot write its cards into the new one, and the state goes to the adapter's `replace` now
   * (when it has one) instead of a debounced save.
   */
  readonly replaced: () => void;
  readonly dispose: () => void;
  /**
   * Whether anything is not stored yet: an unsaved change of the workspace or its audit log, or a
   * save in flight. Such a slice is never unloaded.
   */
  readonly isDirty: () => boolean;
  /** Stops without saving: the workspace was deleted, its keys must stay gone. */
  readonly discard: () => void;
  /** The adapter's `setLive`; resolves at once without one. */
  readonly setLive: (live: boolean) => Promise<void>;
}

export interface PersistenceOptions {
  /**
   * Storage could not be read on load: never write (what is stored is unknown, so it must not be
   * replaced) and show the save failure from the start.
   */
  unavailable?: boolean;
  debounceMs?: number;
  maxWaitMs?: number;
  /** Saved by the same debounced loop; not exported, not synced. */
  audit?: { log: AuditLog; storage: AuditStorage };
  /** False: start with the adapter's live connection stopped (an inactive workspace). */
  live?: boolean;
}

/**
 * The debounced save loop (spec 06-persistence-sync §1.1): every change to `tree` or `ui` is saved
 * `debounceMs` after the last change, at most `maxWaitMs` after the first unsaved one, and at once
 * when the page hides or before an external state is applied. The audit log is written after the
 * adapter accepted the workspace state, since its entries describe that state; alone when only the
 * log changed. The status in the store is the adapter's own (`onStatus`) when it has one, else
 * `saved` or `error` from each save; a rejected save is always `error`. The size warning is
 * measured only for an adapter without `onStatus`: a backend adapter's cache is in IndexedDB.
 */
export function createPersistence(
  store: WorkspaceStore,
  adapter: StorageAdapter,
  {
    unavailable = false,
    debounceMs = 300,
    maxWaitMs = 2000,
    audit,
    live = true,
  }: PersistenceOptions = {},
): Persistence {
  let dirty = false;
  let saving = 0;
  let auditDirty = false;
  const blocked = unavailable;
  let trailing: ReturnType<typeof setTimeout> | undefined;
  let maxWait: ReturnType<typeof setTimeout> | undefined;
  let applyingExternal = false;
  const setStatus = (status: SyncStatus) => store.dispatch({ type: "setSyncStatus", status });
  const failed: SyncStatus = { ...SAVED_STATUS, state: "error" };
  if (unavailable) setStatus(failed);
  const offStatus = adapter.onStatus?.(setStatus);
  const measure = (state: PersistedState = store.getState()) => {
    if (offStatus) return;
    store.dispatch({ type: "setOversize", oversize: isOversize(serialisedSize(state)) });
  };
  measure();

  const clearTimers = () => {
    clearTimeout(trailing);
    clearTimeout(maxWait);
    trailing = maxWait = undefined;
  };

  /** A failed audit write loses undo history, not work: warn, keep the workspace status as is. */
  const saveAudit = () => {
    if (!audit || !auditDirty) return;
    auditDirty = false;
    try {
      audit.storage.save(audit.log.getEntries());
    } catch (error) {
      console.warn(`ChloroFilOS: audit log not saved (${messageOf(error)}).`);
    }
  };

  const flush = (): Promise<boolean> => {
    clearTimers();
    if (blocked) return Promise.resolve(false);
    if (!dirty) {
      saveAudit();
      return Promise.resolve(false);
    }
    dirty = false;
    saving++;
    const { tree } = store.getState();
    const ui = persistedUi(store.getState().ui);
    measure({ tree, ui });
    return adapter.save({ tree, ui }).then(
      () => {
        saving--;
        saveAudit();
        if (!offStatus) setStatus(SAVED_STATUS);
        return true;
      },
      () => {
        saving--;
        dirty = true;
        setStatus(failed);
        return false;
      },
    );
  };

  const schedule = () => {
    clearTimeout(trailing);
    trailing = setTimeout(() => void flush(), debounceMs);
    maxWait ??= setTimeout(() => void flush(), maxWaitMs);
  };

  let seen = store.getState();
  /**
   * External states are already stored; writing them back would ping-pong between tabs. A status or
   * selection change is not an edit.
   */
  const unsubscribeStore = store.subscribe((state) => {
    const edited = state.tree !== seen.tree || !samePersistedUi(state.ui, seen.ui);
    seen = state;
    if (applyingExternal || !edited) return;
    dirty = true;
    schedule();
  });
  const unsubscribeAudit = audit?.log.subscribe(() => {
    auditDirty = true;
    schedule();
  });

  /**
   * This tab's pending edits are written first. If that write succeeded it is the latest: keep it
   * (the other tab adopts it from its own storage event), so the tabs converge. Otherwise only the
   * other tab's tree, theme and tool approvals are applied; this tab keeps its own focus, panel and
   * expansion. An unchanged tree keeps its identity.
   */
  const applyExternal = async (external: PersistedState) => {
    if (await flush()) return;
    const current = store.getState();
    const sameTree = JSON.stringify(external.tree) === JSON.stringify(current.tree);
    const theme = external.ui.theme;
    const toolApprovals = external.ui.toolApprovals;
    const sameApprovals =
      JSON.stringify(toolApprovals ?? []) === JSON.stringify(current.ui.toolApprovals ?? []);
    if (sameTree && theme === current.ui.theme && sameApprovals) return;
    const nextUi: { -readonly [K in keyof PersistedState["ui"]]: PersistedState["ui"][K] } = {
      ...current.ui,
      theme,
    };
    if (toolApprovals && toolApprovals.length > 0) nextUi.toolApprovals = toolApprovals;
    else delete nextUi.toolApprovals;
    applyingExternal = true;
    try {
      store.dispatch({
        type: "replaceWorkspace",
        state: adoptDocked({ tree: sameTree ? current.tree : external.tree, ui: nextUi }),
      });
      measure();
    } finally {
      applyingExternal = false;
    }
  };
  if (!live) void adapter.setLive?.(false);
  const unsubscribeAdapter = adapter.subscribe?.((external) => {
    void applyExternal(external);
  });

  const onVisibility = () => {
    if (document.visibilityState === "hidden") void flush();
  };
  document.addEventListener("visibilitychange", onVisibility);
  const onPageHide = () => {
    void flush();
  };
  window.addEventListener("pagehide", onPageHide);

  const stop = () => {
    unsubscribeStore();
    unsubscribeAudit?.();
    unsubscribeAdapter?.();
    offStatus?.();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onPageHide);
  };

  return {
    flush,
    resolveConflict(id, keep) {
      adapter.resolveConflict?.(id, keep);
    },
    replaced() {
      measure();
      if (audit) {
        audit.log.clear();
        try {
          audit.storage.clear();
        } catch (error) {
          console.warn(`ChloroFilOS: stored audit log not cleared (${messageOf(error)}).`);
        }
      }
      if (!adapter.replace || blocked) return;
      clearTimers();
      dirty = false;
      const { tree, ui } = store.getState();
      adapter.replace({ tree, ui: persistedUi(ui) }).then(saveAudit, () => setStatus(failed));
    },
    dispose() {
      void flush();
      stop();
    },
    isDirty: () => dirty || auditDirty || saving > 0,
    discard() {
      clearTimers();
      dirty = auditDirty = false;
      stop();
    },
    setLive: (on) => adapter.setLive?.(on) ?? Promise.resolve(),
  };
}
