/**
 * The storage and page-hold banners and the conflict dialog. The rules are shell-common's and
 * core's.
 */
import { type Accessor, createMemo } from "solid-js";
import { type CardId, selectOversize, selectSyncStatus, type SyncConflict } from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { pageHoldText } from "@/shell-common/pageHold";
import { type StorageBanner, storageBanner } from "@/shell-common/strings";
import { accessorOf, watch } from "./reactive";
import type { SolidShell } from "./shell";

/** The storage banner now (one at a time), or null. */
export function useStorageBanner(shell: SolidShell): Accessor<StorageBanner | null> {
  const { store, config } = shell.context;
  const status = useWorkspace(store, selectSyncStatus);
  const oversize = useWorkspace(store, selectOversize);
  return createMemo(() => storageBanner(config.strings, status(), oversize()));
}

/** The page-hold indicator's text; "" without a hold. */
export function usePageHoldText(shell: SolidShell): Accessor<string> {
  const { holds, context } = shell;
  return accessorOf(
    () => pageHoldText(context.config.strings, holds.get()),
    (changed) => holds.subscribe(() => changed()),
  );
}

interface ConflictsState {
  readonly conflicts: Accessor<readonly SyncConflict[]>;
  readonly keep: (id: CardId, which: "mine" | "theirs") => void;
  /** Keeps theirs for every card still listed, then `close`. */
  readonly dismiss: () => void;
}

/**
 * The conflicts listed (spec 06-persistence-sync §7) while the dialog is open: `close` runs once
 * the list is empty, and closing keeps theirs for every card still listed, since the losing local
 * values are held only until the dialog is closed.
 */
export function useConflicts(shell: SolidShell, close: () => void): ConflictsState {
  const status = useWorkspace(shell.context.store, selectSyncStatus);
  const conflicts = createMemo(() => status().conflicts);
  watch(
    () => conflicts().length,
    (n) => {
      if (n === 0) close();
    },
    { immediate: true },
  );
  return {
    conflicts,
    keep: (id, which) => shell.resolveConflict(id, which),
    dismiss: () => {
      for (const { id } of conflicts()) shell.resolveConflict(id, "theirs");
      close();
    },
  };
}
