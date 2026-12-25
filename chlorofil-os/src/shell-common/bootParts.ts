/**
 * What the one-workspace boot (boot.ts) and the multi-workspace boot (workspacesBoot.ts) share
 * (spec 09-architecture §5): the options and the result, loading a workspace into a ready state
 * (root-type check, fresh root, seed, undock), the audit log's storage, the `workspace.*` tools
 * (card history from the backend's feature `history`, blobs from its level L5, when it has them),
 * the provision tools' hooks and write meta, and the trash purge.
 */
import type { WebMcpToolsOptions } from "@/core/browser/webmcpTools";
import {
  LOCAL_PRINCIPAL,
  type AuditEntry,
  type AuditLog,
  type AutoAllowPolicy,
  type CardHistoryEntry,
  type CardId,
  type CommandRegistry,
  conforms,
  createAuditLog,
  createCommandRegistry,
  createStore,
  DEFAULT_CARD_TYPE,
  DEFAULT_LAYOUT_OPTIONS,
  DELETED_OUTPUT,
  type Flags,
  type TileOptions,
  getCardType,
  initialStateFor,
  reducer,
  registerCardTypeTools,
  registerWorkspaceTools,
  selectRootRoleKnown,
  type ServerHistory,
  type Value,
  type WorkspaceDirectory,
  type WorkspaceId,
  type WorkspacesHandle,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";
import { copyDeepLink, deepLinkFor, historySteps } from "@/core/browser/history";
import type { HttpStorageConfig } from "@/core/browser/http";
import type { BackendServices } from "@/core/browser/services";
import {
  type AuditStorage,
  loadWorkspace,
  type Persistence,
  type StorageAdapter,
} from "@/core/browser/storage";
import { registerTrashTools } from "@/core/tools/trashTools";
import { registerUiTools, type UiToolHooks } from "./tools/ui";

/**
 * Where a page keeps its workspace and audit log (spec 06-persistence-sync §1.1, 07-commands §7).
 */
export interface BootStorage {
  readonly workspace: StorageAdapter;
  readonly audit: AuditStorage;
}

/**
 * The boot half of the public mount's options (spec 09-architecture §5). `storage`: default the
 * app's `chlorofil:*` keys. `backend` (spec 06-persistence-sync §1.1, §8): a backend's base URL,
 * workspace id and auth; the workspace is then stored there (`HttpStorageAdapter`) and the audit
 * log under `chlorofil:audit:<workspace id>[:<principal>]`; absent = local. `storage` wins over
 * `backend`. `seed`: builds a fresh workspace through registry calls, against a headless store and
 * registry (the `workspace.*`, `ui.*` and `card.<type>.*` tools, no audit log, so undo never
 * removes seeded cards); the result is saved at once. `rootType`: the root's card type in a fresh
 * workspace, default `container`; it must be registered. `builtInTypes: false` registers none of
 * the built-in types, so only the app's are offered. `flags`: feature flags (spec 08-assistant §4),
 * each off unless set. `workspaces` (decision 108): more than one workspace, `true` or `{
 * directory?, maxLoaded? }` (default the local directory, or the backend's with `backend`; at most
 * 5 loaded); `storage` is then not used; absent = one workspace on the `chlorofil:*` keys. `tiles`:
 * the shell option `tiles` (decision 212), the limits and storage mode `workspace.card.setTile`
 * enforces. `confirm`: host policy pre-approving non-`ui` tool calls without a dialog (spec
 * 07-commands §4.1, decision 265). `webmcpTools`: the WebMCP tools of other origins
 * (`fromOrigins`) as `workspace.webmcp.list` / `.call`, behind the user's consent (decision 308);
 * absent = none.
 */
export interface BootOptions {
  readonly storage?: BootStorage;
  readonly backend?: HttpStorageConfig;
  readonly seed?: (registry: CommandRegistry) => void | Promise<void>;
  readonly rootType?: string;
  readonly builtInTypes?: boolean;
  readonly flags?: Partial<Flags>;
  readonly tiles?: TileOptions;
  readonly confirm?: AutoAllowPolicy;
  readonly webmcpTools?: WebMcpToolsOptions;
  readonly workspaces?:
    | true
    | { readonly directory?: WorkspaceDirectory; readonly maxLoaded?: number };
}

export interface Boot {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly audit: AuditLog;
  readonly storage: BootStorage;
  /**
   * The persistence loop the boot attaches before it resolves (multi-workspace: the active
   * workspace's, decision 267); `dispose` stops it after a last flush.
   */
  readonly persistence: Persistence;
  /** Storage could not be read: run with the initial workspace and the save-failure banner. */
  readonly unavailable: boolean;
  /**
   * Trash items the purge after load removed (spec 05-shell §4.6), for the shell's announcement.
   */
  readonly purged: number;
  /** Stops the hourly purge and the persistence loop; the mount's unmount calls it. */
  readonly dispose: () => void;
  /**
   * The registry's assistant scope root (spec 08-assistant §3): the running assistant card's parent
   * while its turn runs (the turn loop sets it), else null (then the focused card).
   */
  readonly assistantScope: Value<CardId | null>;
  /** Set with `BootOptions.workspaces`. */
  readonly workspaces?: WorkspacesHandle;
}

/**
 * Browser Back / Forward as the `workspace.nav.back` / `forward` tools see them (spec 05-shell
 * §2.6).
 */
export type HistorySteps = typeof historySteps;

/**
 * No history of the workspace's own (a host that owns the URL, `routing="none"`, spec
 * 09-architecture §5): Back and Forward are never possible, so the tools and their keys never move
 * the host page.
 */
export const NO_HISTORY: HistorySteps = {
  back: () => undefined,
  forward: () => undefined,
  canGoBack: () => false,
  canGoForward: () => false,
};

export function loadAudit(storage: AuditStorage): readonly AuditEntry[] {
  try {
    return storage.load();
  } catch {
    return [];
  }
}

/** False when the stored log could not be removed (it still describes the discarded workspace). */
export function clearAudit(storage: AuditStorage): boolean {
  try {
    storage.clear();
    return true;
  } catch (error) {
    console.warn("ChloroFilOS: stored audit log not cleared.", error);
    return false;
  }
}

/**
 * The `workspace.*` tools; `linkTo` the workspace a copied deep link names (multi-workspace: the
 * active one, decision 107); `services` the backend's (card history, the blob store of
 * decision 164).
 */
export function registerTools(
  registry: CommandRegistry,
  audit: AuditLog,
  history: HistorySteps,
  linkTo: () => WorkspaceId | undefined = () => undefined,
  services: () => BackendServices | undefined = () => undefined,
): void {
  registerWorkspaceTools(registry, {
    audit,
    copyLink: async (id) => {
      const workspaceId = linkTo();
      return { url: deepLinkFor(id, workspaceId), copied: await copyDeepLink(id, workspaceId) };
    },
    history,
    serverHistory: () => {
      const found = services();
      return found && serverHistoryOf(found);
    },
    blobs: () => services()?.blobs,
  });
}

/** Pages of a card's history read at most to find one version. */
const MAX_HISTORY_PAGES = 10;

/** The caller a backend version's actor stands for (spec 06-persistence-sync §5.3 kinds). */
function callerOf(kind: string): CardHistoryEntry["caller"] {
  return kind === "user" ? "ui" : kind === "assistant" ? "assistant" : "external";
}

/**
 * The backend's card history (feature `history`, spec 06-persistence-sync §11) as the history
 * tools read it: each `CardVersion` one entry (`id` its `rev`, `tool` its operation, `changes`
 * its fields); a version's fields looked up through the pages of the card's history.
 */
export function serverHistoryOf(services: BackendServices): ServerHistory {
  return {
    available: services.historyAvailable,
    list: async (cardId, subtree, limit) => {
      const page = await services.history(cardId, { subtree, limit });
      return page.items.map((v) => ({
        id: v.rev,
        at: v.at,
        ...(v.actor.id === undefined ? {} : { by: v.actor.id }),
        caller: callerOf(v.actor.kind),
        tool: v.operation,
        cards: [{ id: v.record.id, title: v.record.title ?? "" }],
        changes: [{ cardId: v.record.id, fields: [...v.fields] }],
      }));
    },
    version: async (cardId, rev) => {
      let cursor: string | undefined;
      for (let i = 0; i < MAX_HISTORY_PAGES; i += 1) {
        const page = await services.history(cardId, {
          subtree: false,
          limit: 200,
          ...(cursor ? { cursor } : {}),
        });
        const found = page.items.find((v) => v.rev === rev);
        if (found) {
          const { record } = found;
          if (record.deleted || record.title === undefined || record.autoTitle === undefined) {
            return undefined;
          }
          return {
            title: record.title,
            autoTitle: record.autoTitle,
            data: record.data,
            capabilities: record.capabilities ?? {},
          };
        }
        if (!page.next) return undefined;
        cursor = page.next;
      }
      return undefined;
    },
  };
}

/** The provision tools' hooks over a backend's services. */
export function notifyHooks(services: BackendServices) {
  const { notifications } = services;
  return {
    available: notifications.available,
    create: notifications.create,
    createMany: notifications.createMany,
    cancel: notifications.cancel,
    people: services.people,
  };
}

/**
 * Each audited call's cards and `{ tool, auditId, caller }` to the services, so their push
 * mutations carry it and the backend's activity entry keeps the tool. Only calls whose entry is
 * in `audit` (multi-workspace: each workspace's own log and services).
 */
export function noteWrites(
  registry: CommandRegistry,
  audit: AuditLog,
  services: BackendServices,
): () => void {
  return registry.onToolCalled(({ detail }) => {
    const { auditId } = detail;
    if (auditId === undefined) return;
    const entry = audit.getEntries().find((e) => e.id === auditId);
    if (!entry) return;
    const ids = new Set([...entry.before, ...entry.after].map((s) => s.id));
    services.noteWrite([...ids], { tool: detail.tool, auditId, caller: detail.caller });
  });
}

/** How often a booted workspace purges its trash (spec 05-shell §4.6). */
export const PURGE_INTERVAL_MS = 3_600_000;

/** `workspace.trash.purge` on the registry's clock (its `now`): how many items it removed. */
export async function purgeTrash(registry: CommandRegistry): Promise<number> {
  const result = await registry.callTool("workspace.trash.purge", {}, "ui");
  return !result.isError && conforms(DELETED_OUTPUT, result.structuredContent)
    ? result.structuredContent.deleted
    : 0;
}

/**
 * The purge on one workspace through a registry of its own (the trash tools only; the purge
 * writes no audit entry): each workspace with more than one loaded (spec 05-shell
 * §4.6); `services` that workspace's backend, whose blobs the purge orphans are removed,
 * `history` its undo history, whose snapshots keep theirs (spec 06-persistence-sync §10,
 * decision 200).
 */
export function purgeStore(
  store: WorkspaceStore,
  flags: BootOptions["flags"],
  services?: BackendServices,
  history: () => readonly AuditEntry[] = () => [],
): Promise<number> {
  const registry = createCommandRegistry(store, {
    dev: import.meta.env.DEV,
    ...(flags ? { flags } : {}),
  });
  registerTrashTools(registry, () => services?.blobs, history);
  return purgeTrash(registry);
}

const nothing = (): undefined => undefined;

/**
 * `ui.*` hooks with no shell behind them: pins, sections and the dock state work; nothing is on
 * screen.
 */
const HEADLESS_UI: UiToolHooks = {
  layout: DEFAULT_LAYOUT_OPTIONS,
  dock: true,
  panel: { localOpen: nothing, setLocalOpen: nothing, peeking: () => false, endPeek: nothing },
  hasTitle: () => false,
  beginRename: () => false,
  openSwitcher: nothing,
  openCardMenu: () => false,
  openSettings: nothing,
  openPicker: nothing,
};

/** `state` after `seed` ran its calls against a headless store and registry. */
async function seeded(
  state: WorkspaceState,
  seed: NonNullable<BootOptions["seed"]>,
  flags: BootOptions["flags"],
): Promise<WorkspaceState> {
  const store = createStore(reducer, state);
  const registry = createCommandRegistry(store, {
    dev: import.meta.env.DEV,
    ...(flags ? { flags } : {}),
  });
  registerTools(registry, createAuditLog(), NO_HISTORY);
  registerUiTools(registry, HEADLESS_UI);
  const offCardTools = registerCardTypeTools(registry);
  try {
    await seed(registry);
  } finally {
    offCardTools();
  }
  return store.getState();
}

/** Why `rootType` cannot be the root's type (not registered), or null. */
export function rootTypeProblem({ rootType = DEFAULT_CARD_TYPE }: BootOptions): string | null {
  return getCardType(rootType) ? null : `ChloroFilOS: the root type ${rootType} is not registered`;
}

/** A workspace loaded and made ready (`loadReady`). */
export interface ReadyWorkspace {
  readonly state: WorkspaceState;
  /** Storage could not be read. */
  readonly unavailable: boolean;
  /** Nothing valid was stored: the audit log starts empty. */
  readonly fresh: boolean;
}

/**
 * Loads a workspace from `storage` and makes it ready (spec 09-architecture §5): a stored root that
 * is not of `rootType` is invalid stored data (one warning); a fresh workspace gets a root of
 * `rootType` (titled `title` when given) and its stored audit log cleared, so undo cannot bring
 * back cards of the discarded one; `seed` (when `seedFresh`) builds a fresh one, saved at once
 * unless storage is unreadable or the old audit log is still stored. `created`: the boot itself
 * just made this workspace in its directory, so a stored root without children (a backend's
 * `POST /workspaces`) is seeded too, in place, and saved at once (spec 06-persistence-sync §2.2,
 * decision 267). `shell.dock: false`: a docked card is undocked, its parent focused.
 */
export async function loadReady(
  storage: BootStorage,
  { seed, rootType = DEFAULT_CARD_TYPE, flags }: BootOptions,
  shell: { readonly dock?: boolean },
  {
    seedFresh,
    created = false,
    title,
  }: { readonly seedFresh: boolean; readonly created?: boolean; readonly title?: string },
): Promise<ReadyWorkspace> {
  const loaded = await loadWorkspace(storage.workspace);
  const { unavailable } = loaded;
  const storedRoot = loaded.state.tree.type;
  const mismatch = !loaded.fresh && storedRoot !== rootType;
  if (mismatch) {
    console.warn(
      `ChloroFilOS: stored workspace is invalid (root type ${storedRoot}, not ${rootType}); starting fresh.`,
    );
  }
  const fresh = loaded.fresh || mismatch;
  const rootDef = getCardType(rootType);
  let state = fresh && rootDef ? initialStateFor(rootDef) : loaded.state;
  if (fresh && title !== undefined) {
    const stamp = { at: new Date().toISOString(), by: LOCAL_PRINCIPAL };
    state = reducer(state, { type: "rename", id: "root", title, stamp });
  }
  const auditCleared = fresh && !unavailable && clearAudit(storage.audit);
  const empty = created && !unavailable && state.tree.children.length === 0;
  if ((fresh || empty) && seed && seedFresh) {
    state = await seeded(state, seed, flags);
    if (fresh ? auditCleared : empty) {
      await storage.workspace.save({ tree: state.tree, ui: state.ui }).catch((error: unknown) => {
        console.warn("ChloroFilOS: seeded workspace not saved.", error);
      });
    }
  }
  if (shell.dock === false) {
    if (state.ui.dockedCardId !== undefined) state = reducer(state, { type: "undock" });
    if (state.ui.bottomDockedCardId !== undefined) {
      state = reducer(state, { type: "undock", position: "bottom" });
    }
  }
  return { state, unavailable, fresh };
}

/**
 * Resolves once a booted workspace is ready for an application's own writes (decision 267, spec
 * 09-architecture §5.1): the boot has attached its persistence loop (so once it resolved) and the
 * caller's role on the root is known (`selectRootRoleKnown`), at once without access control.
 * Never rejects; the store's later states are not watched once it resolved.
 */
export function whenReady(store: WorkspaceStore): Promise<void> {
  return new Promise((resolve) => {
    if (selectRootRoleKnown(store.getState())) {
      resolve();
      return;
    }
    const off = store.subscribe((state) => {
      if (!selectRootRoleKnown(state)) return;
      off();
      resolve();
    });
  });
}
