/**
 * React binding for the core store (spec 09-architecture §4). The context carries the store, the
 * command registry and the persistence loop; it is shell-internal plumbing, not part of the card
 * contract. The shell reads state through the store and changes it only through the registry (spec
 * 07-commands). The `useController*` hooks bind any headless shell controller (core
 * `SnapshotSource`, plan decisions 222, 229) through `useSyncExternalStore`: one generic binding,
 * not one per controller.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  isDockCardId,
  linkTargetId,
  selectDockLinks,
  selectDockSlot,
  type ActivityFeed,
  type AppBridge,
  type Caller,
  cardTypesRevision,
  type CardId,
  type CardNode,
  type CardCapabilities,
  type CommandRegistry,
  DOCK_WIDTH,
  PANEL_WIDTH,
  effectiveCapabilities,
  type ErrorInfo,
  type JsonObject,
  type HoldEntry,
  type LayoutOptions,
  type PageHolds,
  type PanelState,
  type PanelView,
  selectReadOnly,
  selectShellLayout,
  selectOversize,
  selectSyncStatus,
  selectThemeMode,
  type SnapshotSource,
  type StartableSource,
  type ShellLayout,
  type SyncStatus,
  type ThemeMode,
  type ThemePreference,
  type ToolDescriptor,
  type ToolResult,
  type Value,
  type WorkspaceEntry,
  type WorkspaceId,
  type WorkspacesHandle,
  type WorkspaceState,
  type WorkspaceStore,
  onCardTypesChanged,
  watchSnapshot,
} from "@/core";
import type { AssistantBridge } from "@/core/assistant/provider";
import type { BackendServices } from "@/core/browser/services";
import { EMPTY_WATCHES, type WatchState } from "@/core/notifications";
import type { ShareApi } from "@/core/browser/shareClient";
import type { Persistence } from "@/core/browser/storage";

export interface WorkspaceInstances {
  readonly store: WorkspaceStore;
  /** More than one workspace: the boot's handles; absent with one. */
  readonly workspaces?: WorkspacesHandle | undefined;
  readonly registry: CommandRegistry;
  readonly persistence: Persistence;
  /** Trash items the boot's purge removed before the shell mounted (spec 05-shell §4.6). */
  readonly purgedAtBoot: number;
  /**
   * The `ctx.app` factory of iframe card views (spec 02-card-types §5, core/browser/appHost.ts).
   */
  readonly apps: (id: CardId, signal: AbortSignal) => AppBridge;
  /**
   * The storage adapter's share API (spec 06-persistence-sync §9.3, §8); null when it has none
   * (local). With more than one workspace, the active workspace's.
   */
  readonly share: ShareApi | null;
  /** The storage adapter's services (identity, activity, notifications); null without. */
  readonly services: BackendServices | null;
  /** The channel of assistant cards' full views (spec 08-assistant §1). */
  readonly assistant: AssistantBridge;
  /** The feed of activity cards' views (decision 187). */
  readonly activity: ActivityFeed;
  /** The mount's page holds (spec 05-shell §1.5): `ctx.holdPage` and the indicator. */
  readonly holds: PageHolds;
  /**
   * The mount's `onError` (spec 09-architecture §5): told of every view failure the shell shows.
   */
  readonly onError?: ((error: unknown, info: ErrorInfo) => void) | undefined;
}

export const WorkspaceContext = createContext<WorkspaceInstances | null>(null);

function useInstances(hook: string): WorkspaceInstances {
  const instances = useContext(WorkspaceContext);
  if (!instances) throw new Error(`${hook} must be used inside <WorkspaceProvider>`);
  return instances;
}

function useStore(hook: string): WorkspaceStore {
  return useInstances(hook).store;
}

/**
 * `read` must return a cached value for an unchanged state (spec 01-model §2). The snapshot doubles
 * as the server snapshot: a server render reads the store it was given, as the client's first
 * render does.
 */
function useStoreValue<T>(hook: string, read: (state: WorkspaceState) => T): T {
  const store = useStore(hook);
  const snapshot = () => read(store.getState());
  return useSyncExternalStore(store.subscribe, snapshot, snapshot);
}

export function useWorkspaceStore(): WorkspaceStore {
  return useStore("useWorkspaceStore");
}

/** `sel` must be a memoised core selector (spec 01-model §2) so the snapshot is cached. */
export function useWorkspace<T>(sel: (state: WorkspaceState) => T): T {
  return useStoreValue("useWorkspace", sel);
}

export function useWorkspaceTree(): CardNode {
  return useStoreValue("useWorkspaceTree", (state) => state.tree);
}

export function useFocusId(): CardId {
  return useStoreValue("useFocusId", (state) => state.ui.focusId);
}

/** Effective layout for the shell's developer option (spec 05-shell §1.2). */
export function useShellLayout(layout: LayoutOptions): ShellLayout {
  return useStoreValue("useShellLayout", (state) => selectShellLayout(state, layout));
}

/**
 * The navigation panel's mode and open / peek state (spec 05-shell §2.3, core/panel.ts). Server
 * render and hydration use the frozen wide view, so a narrow client hydrates what the server sent
 * and then renders its own view.
 */
export function usePanelView(panel: PanelState): PanelView {
  return useSyncExternalStore(panel.subscribe, panel.get, () => panel.serverView);
}

/** A slice of an observable value; `select` must return a primitive or a cached object. */
export function useValueSelect<T, U>(value: Value<T>, select: (current: T) => U): U {
  const snapshot = () => select(value.get());
  return useSyncExternalStore(value.subscribe, snapshot, snapshot);
}

/**
 * The theme in effect (spec 05-shell §6.3, `selectThemeMode`: `system` resolved); what a card's
 * `ctx.theme.mode` mirrors (spec 03-views §1).
 */
export function useThemeMode(): ThemeMode {
  return useStoreValue("useThemeMode", selectThemeMode);
}

/** `ui.theme` as chosen (spec 05-shell §6.3): `dark`, `light` or `system`. */
export function useThemePreference(): ThemePreference {
  return useStoreValue("useThemePreference", (state) => state.ui.theme);
}

export function useExpandedRows(): readonly CardId[] {
  return useStoreValue("useExpandedRows", (state) => state.ui.expandedRows);
}

export function useCommandRegistry(): CommandRegistry {
  return useInstances("useCommandRegistry").registry;
}

/**
 * The tools `caller` sees; a new array whenever a tool is registered or unregistered
 * (`onListChanged`). A dependency for anything derived from `canCall`, which depends on the list.
 */
export function useToolList(caller: Caller): readonly ToolDescriptor[] {
  const registry = useCommandRegistry();
  const snapshot = () => registry.listTools(caller);
  return useSyncExternalStore(registry.onListChanged, snapshot, snapshot);
}

/**
 * A stable `callTool(name, args, "ui")` (spec 07-commands §4: toolbar, tree, menus are caller
 * `ui`).
 */
export function useUiCall(): (tool: string, args?: JsonObject) => Promise<ToolResult> {
  const registry = useCommandRegistry();
  return useCallback((tool, args = {}) => registry.callTool(tool, args, "ui"), [registry]);
}

/** The `ctx.app` factory for iframe card views (spec 02-card-types §5). */
export function useAppBridges(): WorkspaceInstances["apps"] {
  return useInstances("useAppBridges").apps;
}

/** Trash items the boot's purge removed before the shell mounted (spec 05-shell §4.6). */
export function usePurgedAtBoot(): number {
  return useInstances("usePurgedAtBoot").purgedAtBoot;
}

/**
 * The persistence loop of the workspace (spec 06-persistence-sync §1.1): flush, conflicts, audit
 * clearing.
 */
export function usePersistence(): Persistence {
  return useInstances("usePersistence").persistence;
}

/**
 * The capabilities the shell honours for `node` (core `effectiveCapabilities`): its own, with
 * rename, move and delete off while the caller may only view it (spec 06-persistence-sync §9.3).
 */
export function useCapabilities(node: CardNode): CardCapabilities {
  const readOnly = useStoreValue("useCapabilities", (state) => selectReadOnly(state, node.id));
  return useMemo(() => effectiveCapabilities(node, readOnly), [node, readOnly]);
}

/** The adapter's share API; null without one. Whether it is active (L4) is `share.available()`. */
export function useShare(): ShareApi | null {
  return useInstances("useShare").share;
}

/** The adapter's backend services; null without a backend. */
export function useServices(): BackendServices | null {
  return useInstances("useServices").services;
}

/**
 * A number that changes whenever the backend's capabilities change, e.g. when they arrive after a
 * load with the backend unreachable (spec 06-persistence-sync §8), so features turn on without a
 * remount; 0 without a backend.
 */
export function useBackendCapsVersion(): number {
  const services = useInstances("useBackendCapsVersion").services;
  const subscribe = useCallback(
    (listener: () => void) => services?.onCapabilities(listener) ?? (() => undefined),
    [services],
  );
  const read = useCallback(() => services?.capsVersion() ?? 0, [services]);
  return useSyncExternalStore(subscribe, read, read);
}

/** The user's card watches in this workspace (plan decision 103); empty without a backend. */
export function useWatches(): WatchState {
  const watches = useInstances("useWatches").services?.notifications.watches;
  const subscribe = useCallback(
    (listener: () => void) => watches?.subscribe(listener) ?? (() => undefined),
    [watches],
  );
  const read = useCallback(() => watches?.get() ?? EMPTY_WATCHES, [watches]);
  return useSyncExternalStore(subscribe, read, read);
}

/** The channel of assistant cards' full views (spec 08-assistant §1). */
export function useAssistantBridge(): AssistantBridge {
  return useInstances("useAssistantBridge").assistant;
}

/** The feed of activity cards' views (decision 187). */
export function useActivityFeed(): ActivityFeed {
  return useInstances("useActivityFeed").activity;
}

/** The mount's page holds (spec 05-shell §1.5). */
export function usePageHolds(): PageHolds {
  return useInstances("usePageHolds").holds;
}

/** The active page holds, oldest first (spec 05-shell §1.5). */
export function usePageHoldList(): readonly HoldEntry[] {
  const holds = usePageHolds();
  return useSyncExternalStore(holds.subscribe, holds.get, holds.get);
}

/** The mount's `onError` (spec 09-architecture §5), if any. */
export function useErrorHook(): WorkspaceInstances["onError"] {
  return useInstances("useErrorHook").onError;
}

/** The card docked beside the stage (spec 05-shell §1.4), if any. */
export function useDockedCardId(): CardId | undefined {
  return useStoreValue("useDockedCardId", (state) => state.ui.dockedCardId);
}

/**
 * Whether card `id` is docked, in the side or the bottom slot (spec 05-shell §1.4, decision 239).
 */
export function useIsDocked(id: CardId): boolean {
  return useStoreValue("useIsDocked", (state) => selectDockSlot(state, id) !== undefined);
}

/**
 * The cards in the side and the bottom dock slot, joined by a line break; "" when both are empty.
 */
export function useDockedKey(): string {
  return useStoreValue("useDockedKey", (state) => {
    const sideLinks = selectDockLinks(state.tree, "side")
      .map(linkTargetId)
      .filter((t): t is string => Boolean(t));
    const bottomLinks = selectDockLinks(state.tree, "bottom")
      .map(linkTargetId)
      .filter((t): t is string => Boolean(t));
    const sideDirect =
      state.ui.dockedCardId && !isDockCardId(state.ui.dockedCardId) ? [state.ui.dockedCardId] : [];
    const bottomDirect =
      state.ui.bottomDockedCardId && !isDockCardId(state.ui.bottomDockedCardId)
        ? [state.ui.bottomDockedCardId]
        : [];
    return [...sideLinks, ...bottomLinks, ...sideDirect, ...bottomDirect].join("\n");
  });
}

/** The dock's width in px on this device (spec 05-shell §1.4); `DOCK_WIDTH.initial` while unset. */
export function useDockWidth(): number {
  return useStoreValue("useDockWidth", (state) => state.ui.dockWidth ?? DOCK_WIDTH.initial);
}

/**
 * The navigation panel's width in px on this device (spec 05-shell §2.3, decision 206);
 * `PANEL_WIDTH.initial` while unset.
 */
export function usePanelWidth(): number {
  return useStoreValue("usePanelWidth", (state) => state.ui.panelWidth ?? PANEL_WIDTH.initial);
}

/** Save and sync status (spec 06-persistence-sync §1.1), store state like any other. */
export function useSyncStatus(): SyncStatus {
  return useStoreValue("useSyncStatus", selectSyncStatus);
}

/** Whether the persisted state is over the size warning threshold (spec 05-shell §10). */
export function useOversize(): boolean {
  return useStoreValue("useOversize", selectOversize);
}

/**
 * Changes whenever a card type is registered or removed (spec 02-card-types §2.1): a dependency for
 * anything that reads the type registry (icons, views, which controls show).
 */
export function useCardTypesRevision(): number {
  return useSyncExternalStore(onCardTypesChanged, cardTypesRevision, cardTypesRevision);
}

const NO_ENTRIES: readonly WorkspaceEntry[] = [];
const noRoot = () => () => undefined;

/**
 * More than one workspace: the boot's handles, the active workspace's id and the
 * directory's entries, re-rendering on a switch or a listing change; null handles and no entries
 * with one workspace.
 */
export function useWorkspaces(): {
  readonly workspaces: WorkspacesHandle | null;
  readonly activeId: WorkspaceId | null;
  readonly entries: readonly WorkspaceEntry[];
} {
  const workspaces = useContext(WorkspaceContext)?.workspaces ?? null;
  const root = workspaces?.root;
  const activeId = useSyncExternalStore(
    root?.subscribe ?? noRoot,
    () => root?.getState().active ?? null,
    () => root?.getState().active ?? null,
  );
  const entries = useSyncExternalStore(
    root?.subscribe ?? noRoot,
    () => root?.getState().directory ?? NO_ENTRIES,
    () => root?.getState().directory ?? NO_ENTRIES,
  );
  return { workspaces, activeId, entries };
}

/**
 * A controller's snapshot (core `SnapshotSource`), re-rendering when it changes; `server` is what a
 * server render and hydration show (default: the snapshot).
 */
export function useControllerSnapshot<S>(source: SnapshotSource<S>, server?: () => S): S {
  return useSyncExternalStore(source.subscribe, source.snapshot, server ?? source.snapshot);
}

/**
 * A slice of a controller's snapshot, re-rendering only when the slice changes; `select` must
 * return a primitive or a cached object. A server render reads the snapshot too.
 */
export function useControllerSelect<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
): U {
  const slice = () => select(source.snapshot());
  return useSyncExternalStore(source.subscribe, slice, slice);
}

/** When `useControllerStart` starts its controller. */
export interface ControllerStartOptions {
  /** Start in a layout effect, before the first paint (default: a passive effect). */
  readonly layout?: boolean;
  /** A value whose change stops and starts the controller again (default: none). */
  readonly restartOn?: unknown;
}

/** A layout effect in the browser, a passive one without a document (no server-render warning). */
const useClientLayoutEffect = typeof document === "undefined" ? useEffect : useLayoutEffect;

/**
 * Starts `source` (its store watches, tools, timers) while the calling component is mounted and
 * stops it on unmount or when `source` or `restartOn` change; a server render starts nothing.
 */
export function useControllerStart(
  source: StartableSource<unknown>,
  { layout = false, restartOn }: ControllerStartOptions = {},
): void {
  useClientLayoutEffect(() => (layout ? source.start() : undefined), [source, layout, restartOn]);
  useEffect(() => (layout ? undefined : source.start()), [source, layout, restartOn]);
}

/**
 * Calls `onChange(next, previous)` when `select(snapshot)` changes (by `===`) while the calling
 * component is mounted, without re-rendering it: for imperative work on the page (painting an
 * overlay, capturing an exit image) that must run with the change, before React renders it. Not
 * called for the slice at mount; the latest `select` and `onChange` are used.
 */
export function useControllerWatch<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
  onChange: (next: U, previous: U) => void,
): void {
  const latest = useRef({ select, onChange });
  latest.current = { select, onChange };
  useEffect(
    () =>
      watchSnapshot(
        source,
        (snapshot) => latest.current.select(snapshot),
        (next, previous) => latest.current.onChange(next, previous),
      ),
    [source],
  );
}
