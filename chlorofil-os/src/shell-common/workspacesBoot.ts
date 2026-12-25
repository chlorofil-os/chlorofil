/**
 * The multi-workspace boot (spec 01-model §1, 06-persistence-sync §1.1, 09-architecture §5,
 * decisions 105–108): one root store with a workspace dimension, the directory, lazy loading with
 * at most `maxLoaded` slices, one persistence loop per loaded slice, a live connection for the
 * active workspace only, the switch, rename, delete and import-as-new behind the directory tools,
 * device prefs on `chlorofil:device`, and the active workspace's storage for the shells' share and
 * services.
 */
import { domTileBreakpoint } from "./tiles";
import {
  type AuditEntry,
  type AuditLog,
  type CardId,
  type CardNode,
  collectHistoryOrphans,
  createActiveProjection,
  createAuditLog,
  createCallBinding,
  createCommandRegistry,
  createSliceStore,
  createStore,
  createValue,
  type DevicePrefs,
  followFunctionWorkspace,
  LAST_WORKSPACE,
  LOCAL_PRINCIPAL,
  nextAfterRemove,
  NOT_SAVED,
  reducer,
  type Refusal,
  refuse,
  registerCardTypeTools,
  registerDirectoryTools,
  ROOT_ID,
  slicesToUnload,
  ToolError,
  WORKSPACE_NOT_FOUND,
  type WorkspaceDirectory,
  type WorkspaceEntry,
  type WorkspaceId,
  type WorkspaceLifecycle,
  workspacesReducer,
  type WorkspacesState,
  type WorkspaceStore,
  persistedUi,
} from "@/core";
import { stopRunningTurn } from "@/core/assistant/loop";
import { startWakeTimer } from "@/core/browser/wake";
import { startWebMcp } from "@/core/browser/webmcp";
import { registerWebMcpTools } from "@/core/browser/webmcpTools";
import { importedUi } from "@/core/exportImport";
import type { LinkRedemption } from "@/core/browser/shareClient";
import { createPersistence, type Persistence } from "@/core/browser/storage";
import {
  createBackendWorkspaceDirectory,
  createLocalWorkspaceDirectory,
  loadDevicePrefs,
  saveDevicePrefs,
  subscribeDevicePrefs,
} from "@/core/browser/workspaces";
import {
  type Boot,
  type BootOptions,
  type BootStorage,
  type HistorySteps,
  loadAudit,
  loadReady,
  noteWrites,
  PURGE_INTERVAL_MS,
  purgeStore,
  registerTools,
  rootTypeProblem,
} from "./bootParts";
import { registerNotifyTools } from "./tools/notifyTools";
import { registerWatchTools } from "./tools/watchTools";

/** At most this many loaded workspaces by default (decision 105). */
const MAX_LOADED = 5;

/** A loaded workspace: its storage, audit log, persistence loop and what to stop with it. */
interface Slice {
  readonly id: WorkspaceId;
  readonly storage: BootStorage;
  readonly audit: AuditLog;
  readonly persistence: Persistence;
  /** Its slice of the root store without the device prefs (what its loop saves). */
  readonly raw: WorkspaceStore;
  /** Trash items the purge at load removed (spec 05-shell §4.6). */
  readonly purged: number;
  readonly stop: () => void;
}

/** The audit log of the active workspace, as the undo and history tools and the shells read it. */
function activeAudit(
  log: () => AuditLog | undefined,
  onSwitch: (listener: () => void) => () => void,
): AuditLog {
  return {
    getEntries: () => log()?.getEntries() ?? [],
    subscribe: (listener) => {
      let off = log()?.subscribe(listener);
      const offSwitch = onSwitch(() => {
        off?.();
        off = log()?.subscribe(listener);
        listener();
      });
      return () => {
        offSwitch();
        off?.();
      };
    },
    record: (entry: AuditEntry) => log()?.record(entry),
    markUndone: (id, by) => log()?.markUndone(id, by),
    markRedone: (undoId, by) => log()?.markRedone(undoId, by),
    clear: () => log()?.clear(),
  };
}

/**
 * Boots the workspaces of `options.workspaces` (decisions 105–108). The directory is listed (an
 * empty one gets a first workspace, the only one `seed` runs for, 108, also when the directory
 * created it with an empty root, decision 267); the last active workspace on this device is
 * loaded and active. Each load runs the root-type check, the seed
 * rule and the trash purge on its slice (spec 09-architecture §5, 05-shell §4.6) and starts its
 * persistence loop, live only while active. The switch (`workspace.directory.open`) flushes the
 * active slice (refused when that fails), stops a running assistant turn, loads the target if
 * needed, pulls it (its adapter's `setLive(true)`), idles the one it leaves (which still pushes its
 * outbox) and then activates; slices beyond `maxLoaded` are unloaded, least recently active first,
 * never the active one or one with anything unsaved (105); `order` holds the loaded ids, least
 * recently active first. Registry calls bind to the workspace active when they start
 * (`createCallBinding`); each workspace has its own audit log. The boot's `persistence` is the
 * active workspace's loop as the shells use it (flush before export and import, conflicts).
 */
export async function bootWorkspaces(
  options: BootOptions,
  history: HistorySteps,
  shell: { readonly dock?: boolean },
): Promise<Boot> {
  const problem = rootTypeProblem(options);
  if (problem) throw new Error(problem);
  const { backend, flags, tiles, confirm } = options;
  const config = typeof options.workspaces === "object" ? options.workspaces : {};
  const maxLoaded = config.maxLoaded ?? MAX_LOADED;
  const directory: WorkspaceDirectory =
    config.directory ??
    (backend ? createBackendWorkspaceDirectory(backend) : createLocalWorkspaceDirectory());

  let entries = await directory.list();
  const seedFirst = entries.length === 0;
  if (seedFirst) entries = [await directory.create()];
  const last = directory.lastActive();
  const firstId = entries.find((entry) => entry.id === last)?.id ?? nextAfterRemove(entries, "");
  if (firstId === undefined) throw new Error("ChloroFilOS: the workspace directory is empty");

  const device: DevicePrefs = loadDevicePrefs();
  const initial: WorkspacesState = { active: firstId, spaces: {}, directory: entries, device };
  const root = createStore(workspacesReducer, initial);
  const offFunctions = followFunctionWorkspace(root);
  const slices = new Map<WorkspaceId, Slice>();
  const loading = new Map<WorkspaceId, Promise<Slice | Refusal>>();
  const order: WorkspaceId[] = [];
  const switchListeners = new Set<() => void>();
  const onSwitch = (listener: () => void) => {
    switchListeners.add(listener);
    return () => switchListeners.delete(listener);
  };

  const store = createActiveProjection(root);
  const audit = activeAudit(() => slices.get(root.getState().active)?.audit, onSwitch);
  const assistantScope = createValue<CardId | null>(null);
  const registry = createCommandRegistry(store, {
    audit,
    assistantScope: (current) => assistantScope.get() ?? current.ui.focusId,
    dev: import.meta.env.DEV,
    workspaces: createCallBinding(root, (id) => slices.get(id)?.audit),
    ...(flags ? { flags } : {}),
    ...(tiles ? { tiles } : {}),
    tileBreakpoint: domTileBreakpoint,
    ...(confirm ? { autoAllow: confirm } : {}),
  });
  registerTools(
    registry,
    audit,
    history,
    () => root.getState().active,
    () => storage.get().workspace.services,
  );
  registerCardTypeTools(registry);

  const known = (id: WorkspaceId) => root.getState().directory.some((entry) => entry.id === id);
  const busy = (id: WorkspaceId) => {
    const slice = slices.get(id);
    if (!slice) return false;
    const sync = slice.raw.getState().sync;
    return slice.persistence.isDirty() || (sync?.pending ?? 0) > 0 || sync?.state === "syncing";
  };

  /** Unloads slices beyond `maxLoaded` (never one in `keep` or `busy`). */
  const unloadExtra = (keep: ReadonlySet<WorkspaceId>) => {
    for (const id of slicesToUnload(order, maxLoaded, keep, busy)) {
      const slice = slices.get(id);
      if (!slice) continue;
      slice.persistence.dispose();
      slice.stop();
      slices.delete(id);
      order.splice(order.indexOf(id), 1);
      root.dispatch({ type: "workspaceUnloaded", workspaceId: id });
    }
  };

  /** Loads workspace `id` into its slot (once at a time): ready, purged, its loop started. */
  const load = async (id: WorkspaceId, live: boolean): Promise<Slice | Refusal> => {
    root.dispatch({ type: "workspaceLoading", workspaceId: id });
    const storage = directory.adapterFor(id);
    const entry = root.getState().directory.find((e) => e.id === id);
    let ready;
    try {
      const created = seedFirst && id === firstId;
      ready = await loadReady(storage, options, shell, {
        seedFresh: created,
        created,
        ...(entry ? { title: entry.title } : {}),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      root.dispatch({ type: "workspaceFailed", workspaceId: id, reason });
      return refuse("failed", reason);
    }
    const { unavailable, fresh } = ready;
    let { state } = ready;
    const scratch = createStore(reducer, state);
    const log = createAuditLog(fresh ? [] : loadAudit(storage.audit));
    const purged = await purgeStore(scratch, flags, storage.workspace.services, log.getEntries);
    if (purged > 0 && !unavailable) {
      state = scratch.getState();
      await storage.workspace
        .save({ tree: state.tree, ui: persistedUi(state.ui) })
        .catch((error: unknown) => {
          console.warn("ChloroFilOS: purged workspace not saved.", error);
        });
    }
    root.dispatch({ type: "workspaceLoaded", workspaceId: id, state });
    const raw = createSliceStore(root, id, { raw: true });
    const persistence = createPersistence(raw, storage.workspace, {
      unavailable,
      audit: { log, storage: storage.audit },
      live,
    });
    const { services } = storage.workspace;
    const offMeta = services ? noteWrites(registry, log, services) : () => undefined;
    const offOrphans = services
      ? collectHistoryOrphans(
          log,
          () => raw.getState().tree,
          () => services.blobs,
        )
      : () => undefined;
    let title = state.tree.title;
    directory.retitled?.(id, title);
    const offTitle = root.subscribe((current) => {
      const slot = current.spaces[id];
      if (slot?.status !== "loaded" || slot.state.tree.title === title) return;
      title = slot.state.tree.title;
      directory.retitled?.(id, title);
    });
    const slice: Slice = {
      id,
      storage,
      audit: log,
      persistence,
      raw,
      purged,
      stop: () => {
        offMeta();
        offOrphans();
        offTitle();
      },
    };
    slices.set(id, slice);
    order.push(id);
    return slice;
  };

  const sliceOf = (id: WorkspaceId, live: boolean): Promise<Slice | Refusal> => {
    const loaded = slices.get(id);
    if (loaded) return Promise.resolve(loaded);
    let pending = loading.get(id);
    if (!pending) {
      pending = load(id, live).finally(() => loading.delete(id));
      loading.set(id, pending);
    }
    return pending;
  };

  const first = await sliceOf(firstId, true);
  if (!("persistence" in first)) throw new Error(first.reason);
  const { purged } = first;
  root.dispatch({ type: "activate", workspaceId: firstId, at: new Date().toISOString() });
  directory.setLastActive(firstId, new Date().toISOString());
  const storage = createValue<BootStorage>(first.storage);

  let switching: Promise<unknown> = Promise.resolve();
  /** The switch (decision 108); switches run one after the other. */
  const open = (id: WorkspaceId): Promise<true | Refusal> => {
    const run = async (): Promise<true | Refusal> => {
      if (!known(id)) return WORKSPACE_NOT_FOUND;
      const from = slices.get(root.getState().active);
      if (id === from?.id) return true;
      if (from) {
        await from.persistence.flush();
        if (from.persistence.isDirty()) return NOT_SAVED;
      }
      await stopRunningTurn();
      assistantScope.set(null);
      const target = await sliceOf(id, false);
      if (!("persistence" in target)) return target;
      await target.persistence.setLive(true);
      if (!known(id)) return WORKSPACE_NOT_FOUND;
      void from?.persistence.setLive(false);
      const at = new Date().toISOString();
      root.dispatch({ type: "activate", workspaceId: id, at });
      directory.setLastActive(id, at);
      order.splice(order.indexOf(id), 1);
      order.push(id);
      storage.set(target.storage);
      for (const listener of [...switchListeners]) listener();
      unloadExtra(new Set([id]));
      return true;
    };
    const result = switching.then(run, run);
    switching = result;
    return result;
  };

  const listed = async (): Promise<readonly WorkspaceEntry[]> => {
    const list = await directory.list();
    root.dispatch({ type: "directorySet", directory: list });
    return root.getState().directory;
  };

  const lifecycle: WorkspaceLifecycle = {
    root,
    directory,
    open,
    listed,
    rename: async (id, title) => {
      if (slices.has(id)) {
        const before = root.getState();
        const stamp = { at: new Date().toISOString(), by: LOCAL_PRINCIPAL };
        root.dispatch({ type: "rename", id: ROOT_ID, title, stamp, workspaceId: id });
        if (
          root.getState() === before &&
          before.directory.find((e) => e.id === id)?.title !== title
        ) {
          throw new ToolError(refuse("rejected", "The workspace was not renamed"));
        }
        return;
      }
      await directory.rename(id, title);
      await listed();
    },
    remove: async (id) => {
      if (!known(id)) return WORKSPACE_NOT_FOUND;
      if (root.getState().directory.length <= 1) return LAST_WORKSPACE;
      if (id === root.getState().active) {
        const next = nextAfterRemove(root.getState().directory, id);
        if (next === undefined) return LAST_WORKSPACE;
        const opened = await open(next);
        if (opened !== true) return opened;
      }
      const slice = slices.get(id);
      if (slice) {
        slice.persistence.discard();
        slice.stop();
        slices.delete(id);
        order.splice(order.indexOf(id), 1);
      }
      await directory.remove(id);
      root.dispatch({ type: "workspaceRemoved", workspaceId: id });
      await listed();
      return true;
    },
  };
  const offDirectory = registerDirectoryTools(registry, lifecycle);

  const services = () => storage.get().workspace.services;
  const needServices = () => {
    const found = services();
    if (!found) throw new Error("No backend services");
    return found;
  };
  const offNotify = registerNotifyTools(
    registry,
    backend
      ? {
          available: () => services()?.notifications.available() ?? false,
          create: (body) => needServices().notifications.create(body),
          createMany: (items) => needServices().notifications.createMany(items),
          cancel: (key, cardId) => needServices().notifications.cancel(key, cardId),
          people: (cardId) => needServices().people(cardId),
        }
      : null,
  );
  const offWatch = registerWatchTools(
    registry,
    backend
      ? {
          available: () => services()?.notifications.available() ?? false,
          watches: {
            get: () => needServices().notifications.watches.get(),
            subscribe: (listener) => needServices().notifications.watches.subscribe(listener),
            refresh: () => needServices().notifications.watches.refresh(),
            put: (cardId, subtree) => needServices().notifications.watches.put(cardId, subtree),
            remove: (watchId) => needServices().notifications.watches.remove(watchId),
          },
        }
      : null,
  );

  const timer = setInterval(() => {
    for (const slice of slices.values()) {
      const { services: own } = slice.storage.workspace;
      void purgeStore(createSliceStore(root, slice.id), flags, own, slice.audit.getEntries);
    }
  }, PURGE_INTERVAL_MS);

  let savedDevice = root.getState().device;
  const offDevice = root.subscribe((state) => {
    if (state.device === savedDevice || state.device === undefined) return;
    savedDevice = state.device;
    saveDevicePrefs(state.device);
  });
  const offDeviceTabs = subscribeDevicePrefs((prefs) => {
    savedDevice = prefs;
    root.dispatch({ type: "deviceSet", device: prefs });
  });
  const offListing = directory.subscribe?.((list) => {
    root.dispatch({ type: "directorySet", directory: list });
  });

  const persistence: Persistence = {
    flush: () => slices.get(root.getState().active)?.persistence.flush() ?? Promise.resolve(false),
    resolveConflict: (id, keep) =>
      slices.get(root.getState().active)?.persistence.resolveConflict(id, keep),
    replaced: () => slices.get(root.getState().active)?.persistence.replaced(),
    dispose: () => {
      for (const slice of slices.values()) {
        slice.persistence.dispose();
        slice.stop();
      }
      slices.clear();
    },
    isDirty: () => slices.get(root.getState().active)?.persistence.isDirty() ?? false,
    discard: () => undefined,
    setLive: (live) =>
      slices.get(root.getState().active)?.persistence.setLive(live) ?? Promise.resolve(),
  };

  /**
   * A share link in whichever listed workspace it points to (spec 06-persistence-sync §9.3,
   * decision 108): redeemed by the active workspace's adapter; one of another workspace re-lists,
   * opens it (a registry call) and is redeemed there, so its cards are read again with the link's
   * role.
   */
  const redeem = async (token: string): Promise<LinkRedemption> => {
    const share = storage.get().workspace.share;
    if (!share) return "expired";
    const target = await share.redeem(token);
    if (target === "expired" || !("workspaceId" in target)) return target;
    await listed();
    if (!known(target.workspaceId)) return target;
    const result = await registry.callTool(
      "workspace.directory.open",
      { workspaceId: target.workspaceId },
      "ui",
    );
    if (result.isError) return target;
    return storage.get().workspace.share?.redeem(token) ?? target;
  };

  /**
   * An exported tree as a new workspace (spec 06-persistence-sync §3, decision 108): created,
   * loaded, replaced by the tree with the UI state an import starts with (card ids kept: unique per
   * workspace), stored through its adapter's import, then opened.
   */
  const importAsNew = async (tree: CardNode): Promise<void> => {
    const entry = await directory.create({ title: tree.title });
    await listed();
    const slice = await sliceOf(entry.id, false);
    if (!("persistence" in slice)) throw new ToolError(slice);
    const current = slice.raw.getState();
    slice.raw.dispatch({
      type: "replaceWorkspace",
      state: { ...current, tree, ui: importedUi(current.ui) },
    });
    slice.persistence.replaced();
    const opened = await open(entry.id);
    if (opened !== true) throw new ToolError(opened);
  };

  const offWake = startWakeTimer(store, registry);
  const offWebMcp = startWebMcp(registry, registry.flags);
  const offWebMcpTools = options.webmcpTools
    ? registerWebMcpTools(registry, options.webmcpTools)
    : () => undefined;
  const dispose = () => {
    clearInterval(timer);
    offWake();
    offWebMcp();
    offWebMcpTools();
    offNotify();
    offWatch();
    offDirectory();
    offDevice();
    offDeviceTabs();
    offListing?.();
    offFunctions();
    persistence.dispose();
  };

  return {
    store,
    registry,
    audit,
    storage: first.storage,
    persistence,
    unavailable: false,
    purged,
    dispose,
    assistantScope,
    workspaces: { root, directory, storage, known, redeem, importAsNew },
  };
}
