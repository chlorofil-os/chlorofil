/** What the Solid shell's dialogs read, kept current by Solid; the rules are shell-common's. */
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  type Setter,
} from "solid-js";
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
  type WorkspaceId,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { useWorkspace } from "@/bindings/solid";
import { trashCounts } from "@/shell-common/dialogParts";
import { callUi } from "@/shell-common/controller";
import { historyFailed, historyRows, loadHistory, restoreVersion } from "@/shell-common/history";
import { type SettingsRowModel, settingsRows, settingsTitle } from "@/shell-common/settings";
import { fill, refusalText } from "@/shell-common/strings";
import { wordedViewsOf } from "@/shell-common/wordedViews";
import { newWorkspaceArgs, type WorkspaceRow, workspaceRows } from "@/shell-common/workspaces";
import type { SolidShell } from "./shell";

/** A flag set by `flash` and cleared `ms` later (a "Copied" label). */
export function useFlash(ms: number): { readonly on: Accessor<boolean>; flash: () => void } {
  const [flag, setFlag] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    clearTimeout(timer);
  });
  return {
    on: flag,
    flash: () => {
      clearTimeout(timer);
      setFlag(true);
      timer = setTimeout(() => {
        setFlag(false);
      }, ms);
    },
  };
}

/** The workspace tree, re-read on every change. */
export function useTree(shell: SolidShell): Accessor<CardNode> {
  return useWorkspace(shell.context.store, (state) => state.tree);
}

/** What the Empty trash confirmation counts: the bin items and the links they leave broken. */
export function useTrashCounts(shell: SolidShell): Accessor<ReturnType<typeof trashCounts>> {
  const tree = useTree(shell);
  return createMemo(() => trashCounts(tree()));
}

/** The Settings dialog of a card (spec 05-shell §4.4). */
interface CardSettingsState {
  readonly node: Accessor<CardNode | undefined>;
  readonly title: Accessor<string>;
  readonly rows: Accessor<SettingsRowModel[]>;
  /** The type's `views.settings` (its worded one, if any), else undefined. */
  readonly view: Accessor<Lazy<CardView<FullContext>> | undefined>;
  readonly copied: Accessor<boolean>;
  readonly copyId: () => void;
}

/** The Settings dialog of card `id`: its fixed rows, the type's settings view, Copy card ID. */
export function useCardSettings(shell: SolidShell, id: CardId): CardSettingsState {
  const { store, config } = shell.context;
  const state = useWorkspace(store, (now) => now);
  const node = createMemo(() => selectNode(state().tree, id));
  const { on: copied, flash } = useFlash(2000);
  return {
    node,
    title: createMemo(() => {
      const now = node();
      return now ? settingsTitle(now) : "";
    }),
    rows: createMemo(() => {
      const now = node();
      return now ? settingsRows(config, state().tree, now) : [];
    }),
    view: createMemo(() => {
      const now = node();
      const def = now && cardTypeStatus(now) === "ok" ? getCardType(now.type) : undefined;
      return def && (wordedViewsOf(def)?.(config.strings).settings ?? def.views.settings);
    }),
    copied,
    copyId: () =>
      void copyText(id).then((ok) => {
        if (ok) flash();
      }),
  };
}

/** The History dialog of a card (spec 07-commands §7.3, decision 162). */
interface HistoryState {
  readonly title: Accessor<string>;
  readonly subtree: Accessor<boolean>;
  readonly setSubtree: Setter<boolean>;
  readonly entries: Accessor<readonly CardHistoryEntry[] | null>;
  readonly rows: Accessor<ReturnType<typeof historyRows>>;
  readonly error: Accessor<string>;
  readonly restore: (entryId: string) => void;
}

/**
 * The History of card `id`: `workspace.card.history` (the subtree's with the switch on), read
 * again after every workspace change while open; Restore writes the version an entry left back.
 */
export function useHistory(shell: SolidShell, id: CardId): HistoryState {
  const { registry, config } = shell.context;
  const { strings } = config;
  const tree = useTree(shell);
  const [subtree, setSubtree] = createSignal(false);
  const [entries, setEntries] = createSignal<readonly CardHistoryEntry[] | null>(null);
  const [error, setError] = createSignal("");
  let read = 0;
  createEffect(
    on([tree, subtree], ([, deep]) => {
      const mine = (read += 1);
      void loadHistory(registry, id, deep).then((list) => {
        if (mine !== read) return;
        if (historyFailed(list)) setError(refusalText(strings, list));
        else setEntries(list);
      });
    }),
  );
  onCleanup(() => {
    read += 1;
  });
  return {
    title: createMemo(() =>
      fill(strings.historyTitle, { title: selectNode(tree(), id)?.title ?? "" }),
    ),
    subtree,
    setSubtree,
    entries,
    rows: createMemo(() => {
      const list = entries();
      return list ? historyRows(registry, strings, id, list) : [];
    }),
    error,
    restore: (entryId) =>
      void restoreVersion(registry, id, entryId).then((outcome) => {
        setError(outcome === true ? "" : refusalText(strings, outcome));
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
  readonly rows: Accessor<readonly WorkspaceRow[]>;
  readonly editing: Accessor<WorkspaceRef | null>;
  readonly setEditing: Setter<WorkspaceRef | null>;
  readonly creating: Accessor<boolean>;
  readonly setCreating: Setter<boolean>;
  readonly newTitle: Accessor<string>;
  readonly setNewTitle: Setter<string>;
  readonly pendingDelete: Accessor<WorkspaceRef | null>;
  readonly setPendingDelete: Setter<WorkspaceRef | null>;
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
  shell: SolidShell,
  create: boolean,
  close: () => void,
): ManageWorkspacesState {
  const { context, workspaces } = shell;
  const { registry, config } = context;
  const read = () => (workspaces ? workspaceRows(workspaces, registry, config.strings) : []);
  const [rows, setRows] = createSignal<readonly WorkspaceRow[]>(read());
  const update = () => {
    setRows(read());
  };
  if (workspaces) onCleanup(workspaces.root.subscribe(update));
  onCleanup(registry.onListChanged(update));
  const [editing, setEditing] = createSignal<WorkspaceRef | null>(null);
  const [creating, setCreating] = createSignal(create);
  const [newTitle, setNewTitle] = createSignal("");
  const [pendingDelete, setPendingDelete] = createSignal<WorkspaceRef | null>(null);
  let cancelled = false;
  return {
    rows,
    editing,
    setEditing,
    creating,
    setCreating,
    newTitle,
    setNewTitle,
    pendingDelete,
    setPendingDelete,
    saveRename: () => {
      const now = editing();
      if (cancelled || !now) {
        cancelled = false;
        return;
      }
      const title = now.title.trim();
      const row = rows().find((r) => r.id === now.id);
      if (title && row && title !== row.title) {
        void callUi(context, "workspace.directory.rename", { workspaceId: now.id, title });
      }
      setEditing(null);
    },
    startRename: (row) => {
      cancelled = false;
      setEditing({ id: row.id, title: row.title });
    },
    cancelRename: () => {
      cancelled = true;
      setEditing(null);
    },
    submitCreate: (form) => {
      void callUi(context, "workspace.directory.create", newWorkspaceArgs(newTitle(), form));
      setNewTitle("");
      setCreating(false);
      close();
    },
    open: (row) => {
      if (!row.active) void callUi(context, "workspace.directory.open", { workspaceId: row.id });
      close();
    },
    confirmDelete: () => {
      const pending = pendingDelete();
      if (pending) void callUi(context, "workspace.directory.delete", { workspaceId: pending.id });
      setPendingDelete(null);
    },
  };
}
