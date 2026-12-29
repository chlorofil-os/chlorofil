/** The save and sync status signals every shell gives (spec 06-persistence-sync §1.1). */
import { selectSyncStatus, watch, type WorkspaceStore } from "@/core";
import { type ShellStrings, syncStatusText } from "./strings";

/** The attribute on `<html>` while the save status is `error`. */
const SAVE_FAILED_ATTR = "data-save-failed";

/**
 * Keeps `root`'s `data-save-failed` in step with the save status. Returns the disposer, which
 * removes the attribute.
 */
export function markSaveFailed(
  store: WorkspaceStore,
  root: HTMLElement = document.documentElement,
): () => void {
  const mark = () =>
    root.toggleAttribute(SAVE_FAILED_ATTR, selectSyncStatus(store.getState()).state === "error");
  mark();
  const off = watch(store, selectSyncStatus, mark);
  return () => {
    off();
    root.removeAttribute(SAVE_FAILED_ATTR);
  };
}

/**
 * Announces every transition of the sync status into `offline`, `conflict` or `error` with the
 * indicator's text. Returns the unsubscribe.
 */
export function announceSyncStatus(
  store: WorkspaceStore,
  strings: ShellStrings,
  announce: (text: string) => void,
): () => void {
  return watch(
    store,
    (state) => selectSyncStatus(state).state,
    (state, _previous, full) => {
      if (state === "offline" || state === "conflict" || state === "error") {
        announce(syncStatusText(strings, selectSyncStatus(full)));
      }
    },
  );
}
