/** What the Vue shell's dialogs read, kept current by Vue; the rules are shell-common's. */
import { computed, type ComputedRef, onScopeDispose, type Ref, ref, shallowRef, watch } from "vue";
import {
  type CardHistoryEntry,
  type CardId,
  type CardNode,
  cardTypeStatus,
  type CardView,
  type FullContext,
  getCardType,
  type Lazy,
  selectNode,
  type Value,
  type WorkspaceId,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { useWorkspace } from "@/bindings/vue";
import { trashCounts } from "@/shell-common/dialogParts";
import { callUi } from "@/shell-common/controller";
import { historyFailed, historyRows, loadHistory, restoreVersion } from "@/shell-common/history";
import { type SettingsRowModel, settingsRows, settingsTitle } from "@/shell-common/settings";
import { fill, refusalText } from "@/shell-common/strings";
import { wordedViewsOf } from "@/shell-common/wordedViews";
import { newWorkspaceArgs, type WorkspaceRow, workspaceRows } from "@/shell-common/workspaces";
import type { VueShell } from "./shell";

/** A flag set by `flash` and cleared `ms` later (a "Copied" label). */
export function useFlash(ms: number): { readonly on: Readonly<Ref<boolean>>; flash: () => void } {
  const on = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onScopeDispose(() => clearTimeout(timer));
  return {
    on,
    flash: () => {
      clearTimeout(timer);
      on.value = true;
      timer = setTimeout(() => {
        on.value = false;
      }, ms);
    },
  };
}

/** The workspace tree, re-read on every change. */
export function useTree(shell: VueShell): Readonly<Ref<CardNode>> {
  return useWorkspace(shell.context.store, (state) => state.tree);
}

/** What the Empty trash confirmation counts: the bin items and the links they leave broken. */
export function useTrashCounts(shell: VueShell): ComputedRef<ReturnType<typeof trashCounts>> {
  const tree = useTree(shell);
  return computed(() => trashCounts(tree.value));
}

/** The Settings dialog of a card (spec 05-shell §4.4). */
interface CardSettingsState {
  readonly node: ComputedRef<CardNode | undefined>;
  readonly title: ComputedRef<string>;
  readonly rows: ComputedRef<SettingsRowModel[]>;
  /** The type's `views.settings` (its worded one, if any), else undefined. */
  readonly view: ComputedRef<Lazy<CardView<FullContext>> | undefined>;
  readonly copied: Readonly<Ref<boolean>>;
  readonly copyId: () => void;
}

/** The Settings dialog of card `id`: its fixed rows, the type's settings view, Copy card ID. */
export function useCardSettings(shell: VueShell, id: CardId): CardSettingsState {
  const { store, config } = shell.context;
  const state = useWorkspace(store, (now) => now);
  const node = computed(() => selectNode(state.value.tree, id));
  const { on, flash } = useFlash(2000);
  return {
    node,
    title: computed(() => (node.value ? settingsTitle(node.value) : "")),
    rows: computed(() => (node.value ? settingsRows(config, state.value.tree, node.value) : [])),
    view: computed(() => {
      const now = node.value;
      const def = now && cardTypeStatus(now) === "ok" ? getCardType(now.type) : undefined;
      return def && (wordedViewsOf(def)?.(config.strings).settings ?? def.views.settings);
    }),
    copied: on,
    copyId: () =>
      void copyText(id).then((ok) => {
        if (ok) flash();
      }),
  };
}

/** The History dialog of a card (spec 07-commands §7.3, decision 162). */
interface HistoryState {
  readonly title: ComputedRef<string>;
  readonly subtree: Ref<boolean>;
  readonly entries: Readonly<Ref<readonly CardHistoryEntry[] | null>>;
  readonly rows: ComputedRef<ReturnType<typeof historyRows>>;
  readonly error: Readonly<Ref<string>>;
  readonly restore: (entryId: string) => void;
}

/**
 * The History of card `id`: `workspace.card.history` (the subtree's with the switch on), read again
 * after every workspace change while open; Restore writes the version an entry left back.
 */
export function useHistory(shell: VueShell, id: CardId): HistoryState {
  const { registry, config } = shell.context;
  const { strings } = config;
  const tree = useTree(shell);
  const subtree = ref(false);
  const entries = shallowRef<readonly CardHistoryEntry[] | null>(null);
  const error = ref("");
  let read = 0;
  watch(
    [tree, subtree],
    () => {
      const mine = (read += 1);
      void loadHistory(registry, id, subtree.value).then((list) => {
        if (mine !== read) return;
        if (historyFailed(list)) error.value = refusalText(strings, list);
        else entries.value = list;
      });
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    read += 1;
  });
  return {
    title: computed(() =>
      fill(strings.historyTitle, { title: selectNode(tree.value, id)?.title ?? "" }),
    ),
    subtree,
    entries,
    rows: computed(() => (entries.value ? historyRows(registry, strings, id, entries.value) : [])),
    error,
    restore: (entryId) =>
      void restoreVersion(registry, id, entryId).then((outcome) => {
        error.value = outcome === true ? "" : refusalText(strings, outcome);
      }),
  };
}

/** A workspace being renamed or asked about: its id and title. */
interface WorkspaceRef {
  readonly id: WorkspaceId;
  readonly title: string;
}

/** The Manage workspaces dialog (decision 108). */
interface ManageWorkspacesState {
  readonly rows: Readonly<Ref<readonly WorkspaceRow[]>>;
  readonly editing: Ref<WorkspaceRef | null>;
  readonly creating: Ref<boolean>;
  readonly newTitle: Ref<string>;
  readonly pendingDelete: Ref<WorkspaceRef | null>;
  /** Commits the rename in progress (Enter, blur); after `cancelRename` it does nothing. */
  readonly saveRename: () => void;
  readonly startRename: (row: WorkspaceRow) => void;
  readonly cancelRename: () => void;
  /** Creates a workspace with the typed title, then `close`. */
  readonly submitCreate: (form: HTMLFormElement) => void;
  /** Opens `row`'s workspace (unless it is the active one), then `close`. */
  readonly open: (row: WorkspaceRow) => void;
  readonly confirmDelete: () => void;
}

/**
 * "Manage workspaces…" (spec 05-shell §1.2, decision 108): one row per workspace
 * (`workspaceRows`, re-read on every directory and tool list change), each a
 * `workspace.directory.*` call with caller `ui`. Rename and delete keep the dialog; opening or
 * creating a workspace closes it.
 */
export function useManageWorkspaces(
  shell: VueShell,
  create: boolean,
  close: () => void,
): ManageWorkspacesState {
  const { context, workspaces } = shell;
  const { registry, config } = context;
  const read = () => (workspaces ? workspaceRows(workspaces, registry, config.strings) : []);
  const rows = shallowRef<readonly WorkspaceRow[]>(read());
  const update = () => {
    rows.value = read();
  };
  if (workspaces) onScopeDispose(workspaces.root.subscribe(update));
  onScopeDispose(registry.onListChanged(update));
  const editing = ref<WorkspaceRef | null>(null);
  const creating = ref(create);
  const newTitle = ref("");
  const pendingDelete = ref<WorkspaceRef | null>(null);
  let cancelled = false;
  return {
    rows,
    editing,
    creating,
    newTitle,
    pendingDelete,
    saveRename: () => {
      const now = editing.value;
      if (cancelled || !now) {
        cancelled = false;
        return;
      }
      const title = now.title.trim();
      const row = rows.value.find((r) => r.id === now.id);
      if (title && row && title !== row.title) {
        void callUi(context, "workspace.directory.rename", { workspaceId: now.id, title });
      }
      editing.value = null;
    },
    startRename: (row) => {
      cancelled = false;
      editing.value = { id: row.id, title: row.title };
    },
    cancelRename: () => {
      cancelled = true;
      editing.value = null;
    },
    submitCreate: (form) => {
      void callUi(context, "workspace.directory.create", newWorkspaceArgs(newTitle.value, form));
      newTitle.value = "";
      creating.value = false;
      close();
    },
    open: (row) => {
      if (!row.active) void callUi(context, "workspace.directory.open", { workspaceId: row.id });
      close();
    },
    confirmDelete: () => {
      const pending = pendingDelete.value;
      if (pending) void callUi(context, "workspace.directory.delete", { workspaceId: pending.id });
      pendingDelete.value = null;
    },
  };
}

/** A core `Value` as a `shallowRef`, set on every change until the scope ends. */
export function useValueRef<T>(value: Value<T>): Readonly<Ref<T>> {
  const current = shallowRef(value.get()) as Ref<T>;
  onScopeDispose(
    value.subscribe((next) => {
      current.value = next;
    }),
  );
  return current;
}
