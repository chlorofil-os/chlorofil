/**
 * The Svelte shell's dialogs (spec 05-shell §1.2, §4.4, §4.6, 06-persistence-sync §3, §9.3,
 * 07-commands §4, §7.3), for `Dialogs.svelte` and the dialog components: the text buttons' classes,
 * a flag that flashes ("Copied"), and the state of Settings (its fixed rows, the type's settings
 * view, Copy card ID), History (the entries, the subtree switch, Restore), the Empty trash count,
 * Manage workspaces (rename, create, delete, open) and the registry confirmation's wording. Which
 * dialog is open is the dialog queue's controller's; the rules are shell-common's (settings.ts,
 * history.ts, workspaces.ts).
 */
import { onDestroy, untrack } from "svelte";
import {
  type CardHistoryEntry,
  type CardId,
  type CardNode,
  cardTypeStatus,
  type CardView,
  type ConfirmRequest,
  type FullContext,
  getCardType,
  type Lazy,
  selectNode,
  selectReadOnly,
  selectTrashItems,
  type WorkspaceId,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant } from "@/shell-common/classes";
import { type ConfirmText, confirmText } from "@/shell-common/confirm";
import { callUi } from "@/shell-common/controller";
import { historyFailed, historyRows, loadHistory, restoreVersion } from "@/shell-common/history";
import { type SettingsRowModel, settingsRows, settingsTitle } from "@/shell-common/settings";
import { fill, numberShown, refusalText } from "@/shell-common/strings";
import { wordedViewsOf } from "@/shell-common/wordedViews";
import { type WorkspaceRow, workspaceRows } from "@/shell-common/workspaces";
import { type Current, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** A text button's classes (DS §2.9), as the React shell's `Button`. */
export function textButton(variant: keyof typeof buttonVariant = "secondary", extra?: string) {
  return cn(buttonBase, buttonVariant[variant], extra);
}

/** A flag set by `flash` and cleared `ms` later (a "Copied" label). */
export interface Flash {
  readonly on: boolean;
  readonly flash: () => void;
}

/** A flag set by `flash` and cleared `ms` later, until the component is destroyed. */
export function useFlash(ms: number): Flash {
  let on = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));
  return {
    get on() {
      return on;
    },
    flash: () => {
      clearTimeout(timer);
      on = true;
      timer = setTimeout(() => {
        on = false;
      }, ms);
    },
  };
}

/** The workspace tree, re-read on every change. */
export function useTree(shell: SvelteShell): Current<CardNode> {
  return workspaceCurrent(shell.context.store, (state) => state.tree);
}

/** What the Empty trash confirmation counts: the bin items and the links they leave broken. */
export function useTrashCounts(shell: SvelteShell): Current<{ n: number; links: number }> {
  const tree = useTree(shell);
  const counts = $derived.by(() => {
    const items = selectTrashItems(tree.current);
    return { n: items.length, links: items.reduce((sum, item) => sum + item.refs, 0) };
  });
  return {
    get current() {
      return counts;
    },
  };
}

/**
 * The registry confirmation's wording (spec 07-commands §4, shell-common/confirm.ts): the target
 * card's number only where the shell shows it.
 */
export function toolConfirmText(shell: SvelteShell, request: ConfirmRequest): ConfirmText {
  const { store, config } = shell.context;
  return confirmText(config.strings, request, (id) => {
    const node = selectNode(store.getState().tree, id);
    return !!node && numberShown(config, node);
  });
}

/** The Settings dialog of a card (spec 05-shell §4.4). */
export interface CardSettingsState {
  readonly node: CardNode | undefined;
  readonly title: string;
  readonly rows: SettingsRowModel[];
  readonly readOnly: boolean;
  /** The type's `views.settings` (its worded one, if any), else undefined. */
  readonly view: Lazy<CardView<FullContext>> | undefined;
  readonly copied: boolean;
  readonly copyId: () => void;
}

/** The Settings dialog of card `id`: its fixed rows, the type's settings view, Copy card ID. */
export function useCardSettings(shell: SvelteShell, id: CardId): CardSettingsState {
  const { store, config } = shell.context;
  const state = workspaceCurrent(store, (now) => now);
  const node = $derived(selectNode(state.current.tree, id));
  const flash = useFlash(2000);
  const title = $derived(node ? settingsTitle(node) : "");
  const rows = $derived(node ? settingsRows(config, state.current.tree, node) : []);
  const readOnly = $derived(selectReadOnly(state.current, id));
  const view = $derived.by(() => {
    const def = node && cardTypeStatus(node) === "ok" ? getCardType(node.type) : undefined;
    return def && (wordedViewsOf(def)?.(config.strings).settings ?? def.views.settings);
  });
  return {
    get node() {
      return node;
    },
    get title() {
      return title;
    },
    get rows() {
      return rows;
    },
    get readOnly() {
      return readOnly;
    },
    get view() {
      return view;
    },
    get copied() {
      return flash.on;
    },
    copyId: () =>
      void copyText(id).then((ok) => {
        if (ok) flash.flash();
      }),
  };
}

/** The History dialog of a card (spec 07-commands §7.3, decision 162). */
export interface HistoryState {
  readonly title: string;
  subtree: boolean;
  readonly entries: readonly CardHistoryEntry[] | null;
  readonly rows: ReturnType<typeof historyRows>;
  readonly error: string;
  readonly restore: (entryId: string) => void;
}

/**
 * The History of card `id`: `workspace.card.history` (the subtree's with the switch on), read
 * again after every workspace change while open; Restore writes the version an entry left back.
 */
export function useHistory(shell: SvelteShell, id: CardId): HistoryState {
  const { registry, config } = shell.context;
  const { strings } = config;
  const tree = useTree(shell);
  let subtree = $state(false);
  let entries = $state.raw<readonly CardHistoryEntry[] | null>(null);
  let error = $state("");
  let read = 0;
  $effect.pre(() => {
    void tree.current;
    const whole = subtree;
    untrack(() => {
      const mine = (read += 1);
      void loadHistory(registry, id, whole).then((list) => {
        if (mine !== read) return;
        if (historyFailed(list)) error = refusalText(strings, list);
        else entries = list;
      });
    });
  });
  onDestroy(() => {
    read += 1;
  });
  const title = $derived(
    fill(strings.historyTitle, { title: selectNode(tree.current, id)?.title ?? "" }),
  );
  const rows = $derived(entries ? historyRows(registry, strings, id, entries) : []);
  return {
    get title() {
      return title;
    },
    get subtree() {
      return subtree;
    },
    set subtree(next) {
      subtree = next;
    },
    get entries() {
      return entries;
    },
    get rows() {
      return rows;
    },
    get error() {
      return error;
    },
    restore: (entryId) =>
      void restoreVersion(registry, id, entryId).then((outcome) => {
        error = outcome === true ? "" : refusalText(strings, outcome);
      }),
  };
}

/** A workspace being renamed or asked about: its id and title. */
export interface WorkspaceRef {
  readonly id: WorkspaceId;
  title: string;
}

/** The Manage workspaces dialog (decision 108). */
export interface ManageWorkspacesState {
  readonly rows: readonly WorkspaceRow[];
  editing: WorkspaceRef | null;
  creating: boolean;
  newTitle: string;
  pendingDelete: WorkspaceRef | null;
  /** Commits the rename in progress (Enter, blur); after `cancelRename` it does nothing. */
  readonly saveRename: () => void;
  readonly startRename: (row: WorkspaceRow) => void;
  readonly cancelRename: () => void;
  /** Creates a workspace with the typed title, then `close`. */
  readonly submitCreate: () => void;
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
  shell: SvelteShell,
  create: boolean,
  close: () => void,
): ManageWorkspacesState {
  const { context, workspaces } = shell;
  const { registry, config } = context;
  const read = () => (workspaces ? workspaceRows(workspaces, registry, config.strings) : []);
  let rows = $state.raw<readonly WorkspaceRow[]>(read());
  const update = () => {
    rows = read();
  };
  if (workspaces) onDestroy(workspaces.root.subscribe(update));
  onDestroy(registry.onListChanged(update));
  let editing = $state<WorkspaceRef | null>(null);
  let creating = $state(create);
  let newTitle = $state("");
  let pendingDelete = $state.raw<WorkspaceRef | null>(null);
  let cancelled = false;
  return {
    get rows() {
      return rows;
    },
    get editing() {
      return editing;
    },
    set editing(next) {
      editing = next;
    },
    get creating() {
      return creating;
    },
    set creating(next) {
      creating = next;
    },
    get newTitle() {
      return newTitle;
    },
    set newTitle(next) {
      newTitle = next;
    },
    get pendingDelete() {
      return pendingDelete;
    },
    set pendingDelete(next) {
      pendingDelete = next;
    },
    saveRename: () => {
      const now = editing;
      if (cancelled || !now) {
        cancelled = false;
        return;
      }
      const title = now.title.trim();
      const row = rows.find((r) => r.id === now.id);
      if (title && row && title !== row.title) {
        void callUi(context, "workspace.directory.rename", { workspaceId: now.id, title });
      }
      editing = null;
    },
    startRename: (row) => {
      cancelled = false;
      editing = { id: row.id, title: row.title };
    },
    cancelRename: () => {
      cancelled = true;
      editing = null;
    },
    submitCreate: () => {
      const title = newTitle.trim();
      void callUi(context, "workspace.directory.create", title ? { title } : {});
      newTitle = "";
      creating = false;
      close();
    },
    open: (row) => {
      if (!row.active) void callUi(context, "workspace.directory.open", { workspaceId: row.id });
      close();
    },
    confirmDelete: () => {
      const pending = pendingDelete;
      if (pending) void callUi(context, "workspace.directory.delete", { workspaceId: pending.id });
      pendingDelete = null;
    },
  };
}

/** The value of the input or select an event came from ("" otherwise). */
export function inputValue(event: Event): string {
  const { target } = event;
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    ? target.value
    : "";
}

/** Whether the checkbox an event came from is checked. */
export function inputChecked(event: Event): boolean {
  return event.target instanceof HTMLInputElement && event.target.checked;
}

/** Selects the text of the input an event came from (a link to copy by hand). */
export function selectInput(event: Event): void {
  if (event.target instanceof HTMLInputElement) event.target.select();
}

/**
 * A key per request object (a new number for each new one), so a dialog mounts afresh per request.
 */
export function requestKeys(): (request: object) => number {
  const keys = new WeakMap<object, number>();
  let last = 0;
  return (request) => {
    let key = keys.get(request);
    if (key === undefined) {
      last += 1;
      key = last;
      keys.set(request, key);
    }
    return key;
  };
}
