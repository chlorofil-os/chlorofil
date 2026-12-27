/**
 * The boot (spec 01-model §9, 06-persistence-sync §1.4, 09-architecture §5, decisions 105–108,
 * 248–250): one root store with a tenant and a workspace dimension, the directory, lazy loading with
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
  DEFAULT_CARD_TYPE,
  type DevicePrefs,
  followFunctionWorkspace,
  LAST_WORKSPACE,
  LOCAL_PRINCIPAL,
  LOCAL_TENANT,
  LOCAL_USER,
  memberRefusal,
  type MemberScope,
  newId,
  nextAfterRemove,
  NOT_MEMBER,
  NOT_SAVED,
  reducer,
  type Refusal,
  refuse,
  registerCardTypeTools,
  registerDirectoryTools,
  registerTenantTools,
  ROOT_ID,
  slicesToUnload,
  type TenantId,
  type TenantLifecycle,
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
import { GONE_MESSAGES } from "@/core/sync/problem";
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
  purgeTrash,
  registerTools,
  rootTypeProblem,
  rootTypesOf,
} from "./bootParts";
import { rootMembers, selfMembers, tenantMembers } from "./members";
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
 * Boots the workspaces of `options.directory` (decisions 105–108, 250; default the local
 * directory, or the backend's with `backend`). The user and its tenants come from the directory
 * (`principal`, absent = `LOCAL_USER` in `LOCAL_TENANT`, decision 248). The directory is listed (an
 * empty one gets a first workspace, which `seed` runs for, 108, also when the directory created
 * it with an empty root, decision 267; without a backend `seed` also runs for the only listed
 * workspace when nothing valid is stored for it, as on a fixed directory; the first workspace
 * keeps its root's initial title, which then names its entry); the last active workspace on this
 * device is loaded and active. Each load runs the root-type check, the seed rule and the trash
 * purge on its slice (spec 09-architecture §5, 05-shell §4.6; the hourly purge of the active
 * one goes through the registry, so the shell announces it like any tool call) and starts its
 * persistence loop, live only while active. The switch (`workspace.directory.open`) flushes the
 * active slice (refused when that fails), stops a running assistant turn, loads the target if
 * needed, pulls it (its adapter's `setLive(true)`), idles the one it leaves (which still pushes its
 * outbox) and then activates; slices beyond `maxLoaded` are unloaded, least recently active first,
 * never the active one or one with anything unsaved (105); `order` holds the loaded ids, least
 * recently active first. Registry calls bind to the workspace active when they start
 * (`createCallBinding`) and stamp the active workspace's backend user (`services.me`, else
 * `local`); each workspace has its own audit log and its root type from its entry (decision 298).
 * The boot's `persistence` is the active workspace's loop as the shells use it (flush before
 * export and import, conflicts). A workspace whose adapter reports `gone` (decision 314), or that a
 * re-listing of a directory with tenant operations no longer holds (lost access, decision 252), is
 * dropped: its slice stops without a flush (a deleted one's audit log goes), an active one moves
 * to the most recently opened remaining workspace with "This workspace was deleted" / "You no
 * longer have access", its entry leaves the directory and the id is never loaded again in this
 * page. The tenant switch (`workspace.tenant.open`, decision 313) flushes every loaded slice
 * (`notSaved`), unloads them and opens the tenant's last active workspace; a principal change that
 * drops the active tenant switches to the directory's tenant, else the first remaining one (no
 * lost-access notice when it leaves `local`, decision 321). A tenant left without workspaces
 * (a switch into an empty one, its last one dropped) has none active (`tenantEmptied`, decision
 * 319, the shell's empty state) until a create opens one or a re-listing brings some back, which
 * opens the most recently opened.
 * The tenant and member tools (decisions 315, 316) run on the directory's tenant operations and
 * the loaded workspaces' share APIs.
 */
export async function bootWorkspaces(
  options: BootOptions,
  history: HistorySteps,
  shell: { readonly dock?: boolean },
): Promise<Boot> {
  const problem = rootTypeProblem(options);
  if (problem) throw new Error(problem);
  const { backend, flags, tiles, confirm } = options;
  const maxLoaded = options.maxLoaded ?? MAX_LOADED;
  const directory: WorkspaceDirectory =
    options.directory ??
    (backend ? createBackendWorkspaceDirectory(backend) : createLocalWorkspaceDirectory());
  const { me, tenants } = (await directory.principal?.()) ?? {
    me: LOCAL_USER,
    tenants: [LOCAL_TENANT],
  };
  const activeTenant = directory.tenant?.() ?? LOCAL_TENANT.id;

  let entries = await directory.list();
  const seedFirst = entries.length === 0;
  const { rootType } = options;
  if (seedFirst) entries = [await directory.create(rootType === undefined ? {} : { rootType })];
  const seedOnly = !backend && entries.length === 1;
  const last = directory.lastActive();
  const firstId = entries.find((entry) => entry.id === last)?.id ?? nextAfterRemove(entries, "");
  if (firstId === undefined) throw new Error("ChloroFilOS: the workspace directory is empty");

  const device: DevicePrefs = loadDevicePrefs();
  const initial: WorkspacesState = {
    me,
    tenants,
    activeTenant,
    active: firstId,
    spaces: {},
    directory: entries,
    device,
  };
  const root = createStore(workspacesReducer, initial);
  const offFunctions = followFunctionWorkspace(root);
  const slices = new Map<WorkspaceId, Slice>();
  const dropped = new Set<WorkspaceId>();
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
  const principal = createValue("");
  const registry = createCommandRegistry(store, {
    audit,
    assistantScope: (current) => assistantScope.get() ?? current.ui.focusId,
    dev: import.meta.env.DEV,
    principal: principal.get,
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

  /**
   * Loads workspace `id` into its slot (once at a time): ready, purged, its loop started. `given`
   * is its entry when it is not in the root directory yet (another tenant's).
   */
  const load = async (
    id: WorkspaceId,
    live: boolean,
    given?: WorkspaceEntry,
  ): Promise<Slice | Refusal> => {
    root.dispatch({ type: "workspaceLoading", workspaceId: id });
    const storage = directory.adapterFor(id);
    const entry = given ?? root.getState().directory.find((e) => e.id === id);
    let ready;
    try {
      const created = seedFirst && id === firstId;
      ready = await loadReady(storage, options, shell, {
        seedFresh: created || (seedOnly && id === firstId),
        created,
        ...(entry && !created ? { title: entry.title } : {}),
        ...(entry?.rootType === undefined ? {} : { rootType: entry.rootType }),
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

  const sliceOf = (
    id: WorkspaceId,
    live: boolean,
    given?: WorkspaceEntry,
  ): Promise<Slice | Refusal> => {
    if (dropped.has(id)) return Promise.resolve(WORKSPACE_NOT_FOUND);
    const loaded = slices.get(id);
    if (loaded) return Promise.resolve(loaded);
    let pending = loading.get(id);
    if (!pending) {
      pending = load(id, live, given).finally(() => loading.delete(id));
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
  /** The active workspace's backend user as the registry's stamp principal. */
  const followPrincipal = () => {
    const own = storage.get();
    principal.set("");
    own.workspace.services
      ?.me()
      .then((user) => {
        if (storage.get() === own) principal.set(user?.id ?? "");
      })
      .catch(() => undefined);
  };
  followPrincipal();

  let switching: Promise<unknown> = Promise.resolve();
  /** Runs `step` after every switch, drop and tenant switch queued before it. */
  const queued = <T>(step: () => Promise<T>): Promise<T> => {
    const result = switching.then(step, step);
    switching = result.catch(() => undefined);
    return result;
  };
  /** The switch (decision 108) itself, inside the queue. */
  const openNow = async (id: WorkspaceId): Promise<true | Refusal> => {
    if (!known(id) || dropped.has(id)) return WORKSPACE_NOT_FOUND;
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
    followPrincipal();
    for (const listener of [...switchListeners]) listener();
    unloadExtra(new Set([id]));
    return true;
  };
  /** The switch (decision 108); switches run one after the other. */
  const open = (id: WorkspaceId): Promise<true | Refusal> => queued(() => openNow(id));

  const listed = async (): Promise<readonly WorkspaceEntry[]> => {
    const list = await directory.list();
    root.dispatch({ type: "directorySet", directory: list.filter((e) => !dropped.has(e.id)) });
    return root.getState().directory;
  };

  /**
   * Why a workspace or tenant was dropped: a notice on the active workspace (spec 05-shell §5);
   * with none active the empty state says it (decision 319).
   */
  const notifyDropped = (kind: "deleted" | "lost") => {
    if (root.getState().active === "") {
      root.dispatch({ type: "emptiedBecause", reason: kind });
      return;
    }
    const text = GONE_MESSAGES[kind];
    const at = new Date().toISOString();
    root.dispatch({
      type: "notify",
      notice: { id: newId(), level: "warning", text, source: "local", at },
      workspaceId: root.getState().active,
    });
  };

  /** Every slice stopped and tenant `tenantId` active without a workspace (decision 319). */
  const emptyNow = (tenantId: TenantId = root.getState().activeTenant) => {
    for (const slice of [...slices.values()]) {
      slice.persistence.dispose();
      slice.stop();
      slices.delete(slice.id);
    }
    order.splice(0, order.length);
    root.dispatch({ type: "tenantEmptied", tenantId });
    for (const listener of [...switchListeners]) listener();
  };

  /**
   * Drops workspace `id` for good (decisions 252, 300, 314): its loop stops without saving, a
   * deleted one's audit log goes, an active one moves to the most recently opened remaining
   * workspace (none remaining: the empty state, decision 319), then the entry leaves the
   * directory and the notice shows. Queued with the switches; a second drop of the same id does
   * nothing.
   */
  const drop = (id: WorkspaceId, kind: "deleted" | "lost"): Promise<void> => {
    if (dropped.has(id)) return Promise.resolve();
    dropped.add(id);
    return queued(async () => {
      const slice = slices.get(id);
      if (slice) {
        slice.persistence.discard();
        slice.stop();
        slices.delete(id);
        order.splice(order.indexOf(id), 1);
        if (kind === "deleted") {
          try {
            slice.storage.audit.clear();
          } catch (error) {
            console.warn("ChloroFilOS: the deleted workspace's audit log was not removed.", error);
          }
        }
      }
      const wasActive = root.getState().active === id;
      if (wasActive) {
        const rest = root.getState().directory.filter((e) => !dropped.has(e.id));
        const next = nextAfterRemove(rest, id);
        if (next === undefined) emptyNow();
        else await openNow(next);
      }
      root.dispatch({ type: "membershipSet", workspaceId: id, role: null });
      if (wasActive || slice) notifyDropped(kind);
    });
  };

  const followsAccess = directory.tenants !== undefined;
  /**
   * A listing from the directory: set, and every loaded workspace it no longer holds dropped; in
   * the empty state (decision 319) the most recently opened listed one opens.
   */
  const applyListing = (list: readonly WorkspaceEntry[]) => {
    const kept = list.filter((e) => !dropped.has(e.id));
    root.dispatch({ type: "directorySet", directory: kept });
    if (root.getState().active === "" && kept.length > 0) {
      void queued(async () => {
        const next = nextAfterRemove(root.getState().directory, "");
        return root.getState().active === "" && next !== undefined ? openNow(next) : true;
      });
    }
    if (!followsAccess) return;
    const ids = new Set(kept.map((e) => e.id));
    for (const id of [...slices.keys()]) if (!ids.has(id)) void drop(id, "lost");
  };

  /** The tenant switch (decision 313), inside the queue. */
  const openTenantNow = async (id: TenantId): Promise<true | Refusal> => {
    const state = root.getState();
    if (!state.tenants.some((t) => t.id === id)) return NOT_MEMBER;
    if (id === state.activeTenant) return true;
    for (const slice of slices.values()) {
      await slice.persistence.flush();
      if (slice.persistence.isDirty()) return NOT_SAVED;
    }
    await stopRunningTurn();
    assistantScope.set(null);
    const previous = state.activeTenant;
    directory.activateTenant?.(id);
    let list: WorkspaceEntry[];
    try {
      list = (await directory.list()).filter((e) => !dropped.has(e.id));
    } catch (error) {
      directory.activateTenant?.(previous);
      return memberRefusal(error);
    }
    if (list.length === 0) {
      emptyNow(id);
      return true;
    }
    const last = directory.lastActive();
    const targetId = list.find((e) => e.id === last)?.id ?? nextAfterRemove(list, "");
    const entry = list.find((e) => e.id === targetId);
    if (!entry) {
      directory.activateTenant?.(previous);
      return WORKSPACE_NOT_FOUND;
    }
    const target = await sliceOf(entry.id, false, entry);
    if (!("persistence" in target)) {
      directory.activateTenant?.(previous);
      return target;
    }
    await target.persistence.setLive(true);
    for (const other of [...slices.values()]) {
      if (other.id === entry.id) continue;
      other.persistence.dispose();
      other.stop();
      slices.delete(other.id);
    }
    order.splice(0, order.length, entry.id);
    const at = new Date().toISOString();
    root.dispatch({
      type: "tenantActivate",
      tenantId: id,
      directory: list,
      workspaceId: entry.id,
      at,
    });
    directory.setLastActive(entry.id, at);
    storage.set(target.storage);
    followPrincipal();
    for (const listener of [...switchListeners]) listener();
    return true;
  };
  /** The tenant switch (decision 313); queued with the workspace switches. */
  const openTenant = (id: TenantId): Promise<true | Refusal> => queued(() => openTenantNow(id));

  const lifecycle: WorkspaceLifecycle = {
    root,
    directory,
    open,
    openTenant,
    rootTypes: rootTypesOf(options),
    ...(rootType === undefined ? {} : { rootType }),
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
    /**
     * Its slice goes only once the directory deleted it, so a refused delete keeps the unsaved
     * edits; meanwhile `dropped` holds the id, so nothing opens it or reports it as lost.
     */
    remove: async (id) => {
      if (!known(id) || dropped.has(id)) return WORKSPACE_NOT_FOUND;
      if (root.getState().directory.length <= 1) return LAST_WORKSPACE;
      if (id === root.getState().active) {
        const next = nextAfterRemove(root.getState().directory, id);
        if (next === undefined) return LAST_WORKSPACE;
        const opened = await open(next);
        if (opened !== true) return opened;
      }
      dropped.add(id);
      try {
        await directory.remove(id);
      } catch (error) {
        dropped.delete(id);
        await listed().catch(() => undefined);
        throw error;
      }
      const slice = slices.get(id);
      if (slice) {
        slice.persistence.discard();
        slice.stop();
        slices.delete(id);
        order.splice(order.indexOf(id), 1);
      }
      root.dispatch({ type: "workspaceRemoved", workspaceId: id });
      dropped.delete(id);
      await listed();
      return true;
    },
  };
  const offDirectory = registerDirectoryTools(registry, lifecycle);

  const readPrincipal = async () => {
    const read = await directory.principal?.();
    if (read) root.dispatch({ type: "principalSet", me: read.me, tenants: read.tenants });
  };
  const members = (target: MemberScope) => {
    const state = root.getState();
    if (target.scope === "tenant") {
      const role = state.tenants.find((t) => t.id === target.tenantId)?.role ?? "member";
      return tenantMembers(directory.tenants, target.tenantId, selfMembers(state.me, role));
    }
    const slice = slices.get(target.workspaceId);
    if (!slice) {
      return refuse("notFound", "Open the workspace first: its members are read through it");
    }
    const role = state.directory.find((e) => e.id === target.workspaceId)?.role ?? "owner";
    return rootMembers(slice.storage.workspace.share, selfMembers(state.me, role));
  };
  const tenantLifecycle: TenantLifecycle = {
    root,
    open: openTenant,
    principal: readPrincipal,
    get: (id) => {
      const tenant = root.getState().tenants.find((t) => t.id === id);
      if (directory.tenants && id !== LOCAL_TENANT.id) return directory.tenants.get(id);
      return tenant ? Promise.resolve(tenant) : Promise.reject(new ToolError(NOT_MEMBER));
    },
    creates: () => directory.tenants?.creates() ?? false,
    create: (name) =>
      directory.tenants
        ? directory.tenants.create(name)
        : Promise.reject(new Error("This directory creates no tenants")),
    members,
  };
  const offTenants = registerTenantTools(registry, tenantLifecycle);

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
    const { active } = root.getState();
    for (const slice of slices.values()) {
      const { services: own } = slice.storage.workspace;
      if (slice.id === active) void purgeTrash(registry);
      else void purgeStore(createSliceStore(root, slice.id), flags, own, slice.audit.getEntries);
    }
  }, PURGE_INTERVAL_MS);

  let savedDevice = root.getState().device;
  const offDevice = root.subscribe((state) => {
    if (state.device === savedDevice) return;
    savedDevice = state.device;
    saveDevicePrefs(state.device);
  });
  const offDeviceTabs = subscribeDevicePrefs((prefs) => {
    savedDevice = prefs;
    root.dispatch({ type: "deviceSet", device: prefs });
  });
  /**
   * A listing is the directory's tenant's. During a tenant switch (decision 313) that is not the
   * active one yet: the listing waits for the switch and applies only when the switch landed there.
   */
  const offListing = directory.subscribe?.((list) => {
    const tenantId = directory.tenant?.() ?? root.getState().activeTenant;
    const apply = () => {
      if (root.getState().activeTenant === tenantId) applyListing(list);
    };
    if (root.getState().activeTenant === tenantId) apply();
    else void switching.then(apply);
  });
  const offPrincipal = directory.subscribePrincipal?.((read) => {
    root.dispatch({ type: "principalSet", me: read.me, tenants: read.tenants });
    const { activeTenant } = root.getState();
    if (read.tenants.some((t) => t.id === activeTenant)) return;
    const wanted = directory.tenant?.();
    const next = read.tenants.find((t) => t.id === wanted) ?? read.tenants[0];
    if (!next) return;
    void openTenant(next.id).then((done) => {
      if (done === true && activeTenant !== LOCAL_TENANT.id) notifyDropped("lost");
    });
  });
  /** Every loaded slice whose adapter reports `gone` (decision 314) is dropped. */
  const watchGone = () => {
    for (const slice of slices.values()) {
      const gone = slice.raw.getState().sync?.gone;
      if (gone) void drop(slice.id, gone);
    }
  };
  const offGone = root.subscribe(watchGone);
  watchGone();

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
   * An exported tree as a new workspace (spec 06-persistence-sync §3, decision 108): created with
   * the tree's root type (decision 298), loaded, replaced by the tree with the UI state an import
   * starts with (card ids kept: unique per workspace), stored through its adapter's import, then
   * opened.
   */
  const importAsNew = async (tree: CardNode): Promise<void> => {
    const entry = await directory.create({ title: tree.title, rootType: tree.type });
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
    offTenants();
    offGone();
    offPrincipal?.();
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
    workspaces: {
      root,
      directory,
      storage,
      known,
      redeem,
      importAsNew,
      rootType: rootType ?? DEFAULT_CARD_TYPE,
      rootTypes: rootTypesOf(options),
    },
  };
}
