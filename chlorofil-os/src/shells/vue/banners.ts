/**
 * The storage and page-hold banners and the conflict dialog. The rules are shell-common's and
 * core's.
 */
import { computed, type ComputedRef, onScopeDispose, type Ref, shallowRef, watch } from "vue";
import { type CardId, selectOversize, selectSyncStatus, type SyncConflict } from "@/core";
import { useWorkspace } from "@/bindings/vue";
import { pageHoldText } from "@/shell-common/pageHold";
import { type StorageBanner, storageBanner } from "@/shell-common/strings";
import type { VueShell } from "./shell";

/** The storage banner now (one at a time), or null. */
export function useStorageBanner(shell: VueShell): ComputedRef<StorageBanner | null> {
  const { store, config } = shell.context;
  const status = useWorkspace(store, selectSyncStatus);
  const oversize = useWorkspace(store, selectOversize);
  return computed(() => storageBanner(config.strings, status.value, oversize.value));
}

/** The page-hold indicator's text; "" without a hold. */
export function usePageHoldText(shell: VueShell): Readonly<Ref<string>> {
  const { holds, context } = shell;
  const read = () => pageHoldText(context.config.strings, holds.get());
  const text = shallowRef(read());
  onScopeDispose(
    holds.subscribe(() => {
      text.value = read();
    }),
  );
  return text;
}

interface ConflictsState {
  readonly conflicts: Readonly<Ref<readonly SyncConflict[]>>;
  readonly keep: (id: CardId, which: "mine" | "theirs") => void;
  /** Keeps theirs for every card still listed, then `close`. */
  readonly dismiss: () => void;
}

/**
 * The conflicts listed (spec 06-persistence-sync §7) while the dialog is open: `close` runs once
 * the list is empty, and closing keeps theirs for every card still listed, since the losing local
 * values are held only until the dialog is closed.
 */
export function useConflicts(shell: VueShell, close: () => void): ConflictsState {
  const status = useWorkspace(shell.context.store, selectSyncStatus);
  const conflicts = computed(() => status.value.conflicts);
  watch(
    () => conflicts.value.length,
    (n) => {
      if (n === 0) close();
    },
    { immediate: true },
  );
  return {
    conflicts,
    keep: (id, which) => shell.resolveConflict(id, which),
    dismiss: () => {
      for (const { id } of conflicts.value) shell.resolveConflict(id, "theirs");
      close();
    },
  };
}
