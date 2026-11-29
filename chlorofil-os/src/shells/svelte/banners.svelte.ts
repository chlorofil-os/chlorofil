/**
 * The Svelte shell's storage and page-hold banners and its conflict dialog (spec 05-shell §1.3,
 * §1.5, §10, 06-persistence-sync §1.1, §7), for `Banners.svelte` and `ConflictDialog.svelte`: the
 * storage banner (`storageBanner`: "Not saved" with the backend's title and Sign in, else the
 * size warning), the page-hold indicator's text (`pageHoldText`) and the conflicts listed, with
 * Keep mine, Keep theirs and the close that keeps theirs for every card still listed. The rules
 * are shell-common's and core's.
 */
import { type CardId, selectOversize, selectSyncStatus, type SyncConflict } from "@/core";
import { pageHoldText } from "@/shell-common/pageHold";
import { type StorageBanner, storageBanner } from "@/shell-common/strings";
import { type Current, currentOf, watch, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** The storage banner now (one at a time), or null. */
export function useStorageBanner(shell: SvelteShell): Current<StorageBanner | null> {
  const { store, config } = shell.context;
  const status = workspaceCurrent(store, selectSyncStatus);
  const oversize = workspaceCurrent(store, selectOversize);
  const banner = $derived(storageBanner(config.strings, status.current, oversize.current));
  return {
    get current() {
      return banner;
    },
  };
}

/** The page-hold indicator's text: the newest hold's reason (and how many more); "" without. */
export function usePageHoldText(shell: SvelteShell): Current<string> {
  const { holds, context } = shell;
  return currentOf(
    () => pageHoldText(context.config.strings, holds.get()),
    (changed) => holds.subscribe(() => changed()),
  );
}

/** The conflict dialog's state. */
export interface ConflictsState {
  readonly conflicts: readonly SyncConflict[];
  readonly keep: (id: CardId, which: "mine" | "theirs") => void;
  /** Keeps theirs for every card still listed, then `close`. */
  readonly dismiss: () => void;
}

/**
 * The conflicts listed (spec 06-persistence-sync §7) while the dialog is open: `close` runs once
 * the list is empty, and closing keeps theirs for every card still listed, since the losing
 * local values are held only until the dialog is closed.
 */
export function useConflicts(shell: SvelteShell, close: () => void): ConflictsState {
  const status = workspaceCurrent(shell.context.store, selectSyncStatus);
  const conflicts = $derived(status.current.conflicts);
  watch(
    () => conflicts.length,
    (n) => {
      if (n === 0) close();
    },
    { immediate: true },
  );
  return {
    get conflicts() {
      return conflicts;
    },
    keep: (id, which) => shell.resolveConflict(id, which),
    dismiss: () => {
      for (const { id } of conflicts) shell.resolveConflict(id, "theirs");
      close();
    },
  };
}
