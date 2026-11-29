/**
 * Multi-workspace root state (spec 01-model §1, 09-architecture §3, decisions 105–108): one store
 * with a workspace dimension. `WorkspacesState` holds every loaded workspace as a slot around its
 * `WorkspaceState`; `workspacesReducer` runs `reducer` on one slice (an action's `workspaceId`,
 * absent = the active one). With the directory on, the device prefs (`theme`, `shellLayout`,
 * `panelVisible`, `panelWidth`, `collapsedSections`, `dockWidth`, `dockHeight`, `singleKeys`,
 * `debugModes`; decisions 106, 206, 216) live in `device` and are folded into every slice's `ui`
 * as the shells see it. The `WorkspaceStore` views over one slice (`createSliceStore`) and over
 * the active one (`createActiveProjection`) are what the registry, the shells and the persistence
 * loops read. The `WorkspaceDirectory` interface is here; its implementations are in
 * core/browser/workspaces.ts. No DOM, no I/O.
 */
import type { AuditLog } from "./audit";
import type { CallBinding } from "./commandTypes";
import type { LinkRedemption } from "./browser/shareClient";
import type { AuditStorage, StorageAdapter } from "./browser/storage";
import {
  type CardNode,
  clampDockHeight,
  clampDockWidth,
  clampPanelWidth,
  type PanelSection,
  type ShellLayout,
  type ThemeMode,
  type ThemePreference,
  type UiState,
  type WorkspaceId,
  type WorkspaceState,
  type DebugMode,
} from "./model";
import type { Store, Value } from "./store";
import {
  initialState,
  reducer,
  withDebugMode,
  withToolApproval,
  type WorkspaceAction,
  type WorkspaceStore,
} from "./workspace";

/**
 * The preferences of this device, kept across a switch (decision 106; `chlorofil:device`), and
 * `systemTheme`, the device's colour scheme (store-only, never saved: `saveDevicePrefs` drops it),
 * which `withDevice` sets on every slice as `WorkspaceState.systemTheme`.
 */
export interface DevicePrefs {
  readonly theme?: ThemePreference;
  readonly systemTheme?: ThemeMode;
  readonly shellLayout?: ShellLayout;
  readonly panelVisible?: boolean;
  readonly panelWidth?: number;
  readonly collapsedSections?: readonly PanelSection[];
  readonly dockWidth?: number;
  readonly dockHeight?: number;
  readonly singleKeys?: false;
  readonly debugModes?: readonly DebugMode[];
  readonly toolApprovals?: readonly string[];
}

/**
 * One workspace of the directory. `title` is its root's title (decision 107); `openedAt` when this
 * device last opened it; `pending` while a loaded slice has changes the backend has not taken.
 */
export interface WorkspaceEntry {
  readonly id: WorkspaceId;
  readonly title: string;
  readonly createdAt: string;
  readonly openedAt: string;
  readonly pending?: boolean;
}

/** A workspace in memory: being loaded, loaded, or failed to load. */
export type WorkspaceSlot =
  | { readonly status: "loading" }
  | { readonly status: "loaded"; readonly state: WorkspaceState }
  | { readonly status: "failed"; readonly reason: string };

/** The root state (decision 105). `device` is set only with the directory on. */
export interface WorkspacesState {
  readonly active: WorkspaceId;
  readonly spaces: Readonly<Record<WorkspaceId, WorkspaceSlot>>;
  readonly directory: readonly WorkspaceEntry[];
  readonly device?: DevicePrefs;
}

/**
 * The root actions: every `WorkspaceAction` (on its `workspaceId`'s slice, absent = active) and
 * the slot, directory and device cases. `activate` applies only to a loaded slot (the stage keeps
 * the previous workspace until then); `at` is this device's `openedAt` for it.
 */
export type WorkspacesAction =
  | WorkspaceAction
  | { readonly type: "workspaceLoading"; readonly workspaceId: WorkspaceId }
  | {
      readonly type: "workspaceLoaded";
      readonly workspaceId: WorkspaceId;
      readonly state: WorkspaceState;
    }
  | { readonly type: "workspaceFailed"; readonly workspaceId: WorkspaceId; readonly reason: string }
  | { readonly type: "workspaceUnloaded"; readonly workspaceId: WorkspaceId }
  | { readonly type: "activate"; readonly workspaceId: WorkspaceId; readonly at: string }
  | { readonly type: "directorySet"; readonly directory: readonly WorkspaceEntry[] }
  | { readonly type: "workspaceRemoved"; readonly workspaceId: WorkspaceId }
  | { readonly type: "deviceSet"; readonly device: DevicePrefs };

/** The root store. */
export type WorkspacesStore = Store<WorkspacesState, WorkspacesAction>;

/** A device-pref action's new `device`; the same object when it changes nothing or is not one. */
export function deviceReducer(device: DevicePrefs, action: WorkspaceAction): DevicePrefs {
  switch (action.type) {
    case "setTheme":
      return device.theme === action.theme ? device : { ...device, theme: action.theme };
    case "setShellLayout": {
      if (device.shellLayout === action.layout && device.panelVisible === undefined) return device;
      const { panelVisible: _reset, ...rest } = device;
      return { ...rest, shellLayout: action.layout };
    }
    case "togglePanel":
      return device.panelVisible === action.open
        ? device
        : { ...device, panelVisible: action.open };
    case "setSectionCollapsed": {
      const current = device.collapsedSections ?? [];
      if (current.includes(action.section) === action.collapsed) return device;
      const collapsedSections = action.collapsed
        ? [...current, action.section]
        : current.filter((section) => section !== action.section);
      return { ...device, collapsedSections };
    }
    case "setDockWidth": {
      const dockWidth = clampDockWidth(action.width);
      return device.dockWidth === dockWidth ? device : { ...device, dockWidth };
    }
    case "setDockHeight": {
      const dockHeight = clampDockHeight(action.height);
      return device.dockHeight === dockHeight ? device : { ...device, dockHeight };
    }
    case "setPanelWidth": {
      const panelWidth = clampPanelWidth(action.width);
      return device.panelWidth === panelWidth ? device : { ...device, panelWidth };
    }
    case "setSystemTheme": {
      if ((device.systemTheme ?? "dark") === action.mode) return device;
      const { systemTheme: _, ...rest } = device;
      return action.mode === "dark" ? rest : { ...rest, systemTheme: action.mode };
    }
    case "setSingleKeys": {
      if ((device.singleKeys !== false) === action.on) return device;
      const { singleKeys: _off, ...rest } = device;
      return action.on ? rest : { ...rest, singleKeys: false };
    }
    case "setDebugMode": {
      const debugModes = withDebugMode(device.debugModes, action.mode, action.on);
      if (debugModes === device.debugModes) return device;
      const { debugModes: _modes, ...rest } = device;
      return debugModes ? { ...rest, debugModes } : rest;
    }
    case "setToolApproval": {
      const toolApprovals = withToolApproval(device.toolApprovals, action.key, action.allowed);
      if (toolApprovals === device.toolApprovals) return device;
      const { toolApprovals: _approvals, ...rest } = device;
      return toolApprovals ? { ...rest, toolApprovals } : rest;
    }
    default:
      return device;
  }
}

/** Whether `action` targets device preferences rather than a workspace slice (decision 106). */
export const isDeviceAction = (action: WorkspaceAction): boolean =>
  action.type === "setTheme" ||
  action.type === "setSystemTheme" ||
  action.type === "setShellLayout" ||
  action.type === "togglePanel" ||
  action.type === "setSectionCollapsed" ||
  action.type === "setDockWidth" ||
  action.type === "setDockHeight" ||
  action.type === "setPanelWidth" ||
  action.type === "setSingleKeys" ||
  action.type === "setDebugMode" ||
  action.type === "setToolApproval";

/** `entries` with `id`'s entry changed by `change`; the same array when nothing changed. */
function withEntry(
  entries: readonly WorkspaceEntry[],
  id: WorkspaceId,
  change: (entry: WorkspaceEntry) => WorkspaceEntry,
): readonly WorkspaceEntry[] {
  const index = entries.findIndex((entry) => entry.id === id);
  const current = entries[index];
  if (!current) return entries;
  const updated = change(current);
  return updated === current ? entries : entries.map((entry, i) => (i === index ? updated : entry));
}

/** The entry with `pending` set as `pending` says; the same object when it already is. */
function pendingAs(entry: WorkspaceEntry, pending: boolean): WorkspaceEntry {
  if ((entry.pending === true) === pending) return entry;
  const { pending: _old, ...rest } = entry;
  return pending ? { ...rest, pending: true } : rest;
}

/**
 * The root reducer (decision 105). A workspace action runs `reducer` on its slice (nothing when
 * that slice is not loaded); with `device` set, the device-pref actions change `device` only, so
 * they never travel in a workspace's document (decision 106). A loaded slice and a root rename
 * set the entry's title (a workspace's name is its root's title), a sync status its `pending`
 * marker. `directorySet` keeps the `pending` markers this page
 * knows; `workspaceRemoved` drops the slot and the entry (the caller activates another first).
 */
export function workspacesReducer(
  state: WorkspacesState,
  action: WorkspacesAction,
): WorkspacesState {
  switch (action.type) {
    case "workspaceLoading": {
      if (state.spaces[action.workspaceId]?.status === "loading") return state;
      return { ...state, spaces: { ...state.spaces, [action.workspaceId]: { status: "loading" } } };
    }
    case "workspaceLoaded": {
      const slot = state.spaces[action.workspaceId];
      if (slot?.status === "loaded" && slot.state === action.state) return state;
      const loaded: WorkspaceSlot = { status: "loaded", state: action.state };
      const { title } = action.state.tree;
      const directory = withEntry(state.directory, action.workspaceId, (entry) =>
        entry.title === title ? entry : { ...entry, title },
      );
      return { ...state, spaces: { ...state.spaces, [action.workspaceId]: loaded }, directory };
    }
    case "workspaceFailed": {
      const failed: WorkspaceSlot = { status: "failed", reason: action.reason };
      return { ...state, spaces: { ...state.spaces, [action.workspaceId]: failed } };
    }
    case "workspaceUnloaded": {
      if (!(action.workspaceId in state.spaces) || action.workspaceId === state.active) {
        return state;
      }
      const { [action.workspaceId]: _gone, ...spaces } = state.spaces;
      return { ...state, spaces };
    }
    case "activate": {
      if (state.spaces[action.workspaceId]?.status !== "loaded") return state;
      const directory = withEntry(state.directory, action.workspaceId, (entry) =>
        entry.openedAt === action.at ? entry : { ...entry, openedAt: action.at },
      );
      if (state.active === action.workspaceId && directory === state.directory) return state;
      return { ...state, active: action.workspaceId, directory };
    }
    case "directorySet": {
      const known = new Map(state.directory.map((entry) => [entry.id, entry.pending === true]));
      const directory = action.directory.map((entry) =>
        pendingAs(entry, known.get(entry.id) ?? entry.pending === true),
      );
      return { ...state, directory };
    }
    case "workspaceRemoved": {
      const { [action.workspaceId]: _gone, ...spaces } = state.spaces;
      const directory = state.directory.filter((entry) => entry.id !== action.workspaceId);
      return { ...state, spaces, directory };
    }
    case "deviceSet": {
      if (state.device === action.device) return state;
      const { systemTheme: _stored, ...prefs } = action.device;
      const systemTheme = state.device?.systemTheme;
      return { ...state, device: systemTheme ? { ...prefs, systemTheme } : prefs };
    }
    default:
      return sliceReducer(state, action);
  }
}

/** A workspace action on its slice (or on `device`). */
function sliceReducer(state: WorkspacesState, action: WorkspaceAction): WorkspacesState {
  if (state.device !== undefined && isDeviceAction(action)) {
    const device = deviceReducer(state.device, action);
    return device === state.device ? state : { ...state, device };
  }
  const id = action.workspaceId ?? state.active;
  const slot = state.spaces[id];
  if (slot?.status !== "loaded") return state;
  const next = reducer(slot.state, action);
  if (next === slot.state) return state;
  let directory = state.directory;
  if (next.tree !== slot.state.tree && next.tree.title !== slot.state.tree.title) {
    const title = next.tree.title;
    directory = withEntry(directory, id, (entry) =>
      entry.title === title ? entry : { ...entry, title },
    );
  }
  if (next.sync !== slot.state.sync) {
    const pending = (next.sync?.pending ?? 0) > 0;
    directory = withEntry(directory, id, (entry) => pendingAs(entry, pending));
  }
  return {
    ...state,
    spaces: { ...state.spaces, [id]: { status: "loaded", state: next } },
    directory,
  };
}

const foldedUi = new WeakMap<UiState, { device: DevicePrefs; ui: UiState }>();
const foldedState = new WeakMap<WorkspaceState, { ui: UiState; state: WorkspaceState }>();

/**
 * `slice` as the shells see it with the directory on: its `ui` without its own device fields,
 * with `device`'s (unset = the defaults). Memoised on the slice's `ui` and `device` identity, so
 * node- and `ui`-identity memoisation downstream holds.
 */
export function withDevice(slice: WorkspaceState, device: DevicePrefs | undefined): WorkspaceState {
  if (device === undefined) return slice;
  let ui = foldedUi.get(slice.ui);
  if (ui?.device !== device) {
    const {
      theme: _theme,
      shellLayout: _layout,
      panelVisible: _panel,
      panelWidth: _panelWidth,
      collapsedSections: _sections,
      dockWidth: _dock,
      dockHeight: _dockHeight,
      singleKeys: _keys,
      debugModes: _debug,
      toolApprovals: _approvals,
      ...rest
    } = slice.ui;
    const { systemTheme: _system, ...prefs } = device;
    ui = { device, ui: { ...rest, theme: initialState.ui.theme, ...prefs } };
    foldedUi.set(slice.ui, ui);
  }
  const cached = foldedState.get(slice);
  if (cached?.ui === ui.ui) return cached.state;
  const { systemTheme } = device;
  const state = { ...slice, ui: ui.ui, ...(systemTheme ? { systemTheme } : {}) };
  foldedState.set(slice, { ui: ui.ui, state });
  return state;
}

/** The slice of `id` in `state` with the device prefs folded in; undefined when not loaded. */
export function selectSlice(state: WorkspacesState, id: WorkspaceId): WorkspaceState | undefined {
  const slot = state.spaces[id];
  return slot?.status === "loaded" ? withDevice(slot.state, state.device) : undefined;
}

/** `listener` with the views' change rule: called only when `read` returns another object. */
function subscribeTo<T>(root: WorkspacesStore, read: () => T, listener: (value: T) => void) {
  let last = read();
  return root.subscribe(() => {
    const next = read();
    if (next === last) return;
    last = next;
    listener(next);
  });
}

/**
 * One workspace's slice as a `WorkspaceStore`: its dispatches carry `id`; `getState` keeps the
 * last loaded state once the slot is gone. `raw`: without the device prefs (what its persistence
 * loop saves, so a device change is not an edit of the workspace).
 */
export function createSliceStore(
  root: WorkspacesStore,
  id: WorkspaceId,
  { raw = false }: { readonly raw?: boolean } = {},
): WorkspaceStore {
  let last: WorkspaceState = initialState;
  const getState = (): WorkspaceState => {
    const state = root.getState();
    const slot = state.spaces[id];
    if (slot?.status === "loaded") last = raw ? slot.state : withDevice(slot.state, state.device);
    return last;
  };
  return {
    getState,
    dispatch: (action) => root.dispatch({ ...action, workspaceId: id }),
    subscribe: (listener) => subscribeTo(root, getState, listener),
    isDispatching: root.isDispatching,
  };
}

/**
 * The active workspace as a `WorkspaceStore` (decision 105): what the registry, the bindings,
 * the shells, `ctx` and the selectors read. `getState` is the active slice with the device prefs
 * folded in (`initial` until one is loaded); `subscribe` notifies only when that projection
 * changes, so a background slice's change re-renders nothing. An action without `workspaceId`
 * goes to the slice active when it is dispatched.
 */
export function createActiveProjection(
  root: WorkspacesStore,
  initial: WorkspaceState = initialState,
): WorkspaceStore {
  let last = initial;
  const getState = (): WorkspaceState => {
    const state = root.getState();
    last = selectSlice(state, state.active) ?? last;
    return last;
  };
  return {
    getState,
    dispatch: (action) =>
      root.dispatch(
        action.workspaceId === undefined
          ? { ...action, workspaceId: root.getState().active }
          : action,
      ),
    subscribe: (listener) => subscribeTo(root, getState, listener),
    isDispatching: root.isDispatching,
  };
}

/**
 * The registry's call binding over the root store (decision 105): a call binds to the
 * workspace active when it starts, its `ToolEnv` reads and writes that slice (device prefs
 * folded in) and its audit entry goes to `auditOf(id)`. A slot that is not loaded has no store.
 */
export function createCallBinding(
  root: WorkspacesStore,
  auditOf: (id: WorkspaceId) => AuditLog | undefined,
): CallBinding {
  const stores = new Map<WorkspaceId, WorkspaceStore>();
  return {
    active: () => root.getState().active,
    storeOf: (id) => {
      if (root.getState().spaces[id]?.status !== "loaded") {
        stores.delete(id);
        return undefined;
      }
      let store = stores.get(id);
      if (!store) {
        store = createSliceStore(root, id);
        stores.set(id, store);
      }
      return store;
    },
    auditOf,
  };
}

/**
 * Which loaded workspaces to unload so that at most `max` stay (decision 105): from `order`
 * (least recently active first), never one in `keep` (the active one, the one being activated),
 * never one `busy` (unsaved edits, a save in flight or a non-empty outbox). Fewer than needed when
 * the rest are busy: the next check unloads them.
 */
export function slicesToUnload(
  order: readonly WorkspaceId[],
  max: number,
  keep: ReadonlySet<WorkspaceId>,
  busy: (id: WorkspaceId) => boolean,
): WorkspaceId[] {
  const excess = order.length - Math.max(1, max);
  if (excess <= 0) return [];
  return order.filter((id) => !keep.has(id) && !busy(id)).slice(0, excess);
}

/** The workspace a delete of `removed` opens (decision 108): the most recently opened other. */
export function nextAfterRemove(
  directory: readonly WorkspaceEntry[],
  removed: WorkspaceId,
): WorkspaceId | undefined {
  return directory
    .filter((entry) => entry.id !== removed)
    .reduce<
      WorkspaceEntry | undefined
    >((best, entry) => (best === undefined || entry.openedAt > best.openedAt ? entry : best), undefined)
    ?.id;
}

/**
 * A workspace's storage: its `StorageAdapter` and its audit log's storage (spec 06-persistence-sync
 * §1.1, 07-commands §7).
 */
export interface WorkspaceStorage {
  readonly workspace: StorageAdapter;
  readonly audit: AuditStorage;
}

/**
 * Where the workspaces are listed (decisions 105, 107): local (`chlorofil:workspaces`) or a
 * backend's L1 operations. `create` makes an empty workspace; `rename` renames one this page has
 * not loaded (its stored root and its entry: a loaded one is renamed through its slice, whose
 * save carries the root, and `retitled` records the title in a local listing); `remove` deletes
 * one for good (local: its keys). `adapterFor` is a workspace's storage; `lastActive` /
 * `setLastActive` the last active one on this device (`setLastActive` also stamps its
 * `openedAt`); `subscribe` reports another tab's listing. `manages` false (an L0 backend,
 * decision 107): only the configured workspace, no create or delete.
 */
export interface WorkspaceDirectory {
  readonly list: () => Promise<readonly WorkspaceEntry[]>;
  readonly create: (options?: { readonly title?: string }) => Promise<WorkspaceEntry>;
  readonly rename: (id: WorkspaceId, title: string) => Promise<void>;
  readonly retitled?: (id: WorkspaceId, title: string) => void;
  readonly remove: (id: WorkspaceId) => Promise<void>;
  readonly adapterFor: (id: WorkspaceId) => WorkspaceStorage;
  readonly lastActive: () => WorkspaceId | undefined;
  readonly setLastActive: (id: WorkspaceId, at: string) => void;
  readonly subscribe?: (listener: (entries: readonly WorkspaceEntry[]) => void) => () => void;
  readonly manages?: () => boolean;
}

/**
 * A multi-workspace boot's handles for the shells: the root store and the
 * directory; the active workspace's storage (its `share` and `services`, which the shells follow);
 * whether an id is listed; a share link redeemed in whichever listed workspace it points to
 * (opening that one, spec 06-persistence-sync §9.3, decision 108); an exported tree imported as a
 * new workspace (spec 06-persistence-sync §3, decision 108).
 */
export interface WorkspacesHandle {
  readonly root: WorkspacesStore;
  readonly directory: WorkspaceDirectory;
  readonly storage: Value<WorkspaceStorage>;
  readonly known: (id: WorkspaceId) => boolean;
  readonly redeem: (token: string) => Promise<LinkRedemption>;
  readonly importAsNew: (tree: CardNode) => Promise<void>;
}
