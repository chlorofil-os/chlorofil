/**
 * Builds the `ctx` a card view gets (spec 03-views §1): plain, frozen objects from the store's
 * state, memoised so unchanged inputs give the same object (rule 3), with functions bound to one
 * card and one mount. Every function is a registry call with caller `ui` (rule 10), except `call`:
 * the provision allow-list as caller `card:<id>` (decision 111), and the reads `read`, `query`,
 * `watch` and `resolve`: selectors over the store's state in the card's read scope (decisions 137,
 * 151, 153), and `evaluate` (function references, decision 160). No framework, no DOM beyond the
 * element types the contract names.
 */
import type { AssistantBridge } from "./assistant/provider";
import type { CommandRegistry, ToolDescriptor, ToolResult } from "./commandTypes";
import { ToolNotFoundError } from "./toolResults";
import {
  conforms,
  isJsonValue,
  isPlainObject,
  jsonEqual,
  type JsonObject,
  type JsonValue,
  stringProp,
} from "./jsonSchema";
import { selectReadOnly, selectRole } from "./access";
import { withOwnCard } from "./callerPolicy";
import { evaluate } from "./functions";
import { selectLinkTarget } from "./links";
import {
  ACTIVITY_TYPE,
  APPROVALS_TYPE,
  SHORTCUTS_TYPE,
  DEBUG_TYPE,
  type DebugMode,
  type CardId,
  type CardNode,
  type CardRef,
  TRASH_TYPE,
  type WorkspaceState,
} from "./model";
import { type PathEntry, selectPathEntries } from "./pathContext";
import {
  cardQuerier,
  type CardQuery,
  type CardQueryResult,
  type CardRead,
  readCard,
  readScopeOf,
} from "./query";
import { type RefRead, resolveRef, selectCardRefs } from "./refs";
import { isRefusal, NOT_FOUND, type Refusal, refuse, resultOutcome } from "./refusal";
import {
  actionToolName,
  type CardMeta,
  type ChildSummary,
  getCardType,
  type IconRef,
  isArchiveType,
  type Summary,
  summaryNow,
} from "./registry";
import {
  selectCardMeta,
  selectChildSummaries,
  selectNode,
  selectSummary,
  selectThemeMode,
} from "./selectors";
import { selectBinView } from "./trash";
import {
  type ActivityFeed,
  type AddChildOptions,
  type AppBridge,
  type ApprovalsSwitch,
  type BlobAccess,
  type ConfirmOptions,
  confirmProblem,
  type ContextBySize,
  type DataUpdater,
  type Disposable,
  type ErrorInfo,
  layoutSpecProblem,
  type LayoutSpec,
  type NoticeInput,
  pickedValue,
  type PickOptions,
  pickProblem,
  type PickValue,
  type DebugSwitch,
  type TileBox,
  type ToolApprovalsList,
} from "./view";
import { NO_HOLD, type PageHold } from "./pageHold";
import { cardFieldSchema } from "./rules";
import { CREATE_OUTPUT, createArgs } from "./tools/cardTools";
import type { WorkspaceStore } from "./workspace";

/**
 * Where a builder's functions go: the store, the registry, and the shell's layouts, icons, inline
 * tiles, field forms, confirmation, picker and page holds.
 */
export interface ContextHost {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  /**
   * Renders a layout of the card's children or a query's matches into `el` (full size, spec
   * 03-views §3); `spec` has passed `layoutSpecProblem`.
   */
  readonly mountLayout: (el: HTMLElement, spec: LayoutSpec) => Disposable;
  /** Renders the child icons of the card into `el` (thumbnail size). */
  readonly mountChildIcons: (el: HTMLElement) => Disposable;
  /**
   * The thumbnail's tile now (decision 215, `ctx.tile`): span and measured view box; absent or
   * undefined = no `tile`. Read at each `build`; the shell rebuilds when it changes.
   */
  readonly tile?: () => TileBox | undefined;
  /** Renders card `id`'s inline tile into `el` (spec 03-views §1.6); absent = renders nothing. */
  readonly renderTile?: (el: HTMLElement, id: CardId) => Disposable;
  /** Draws an icon into `el` (`ctx.mountIcon`, decision 220); absent = draws nothing. */
  readonly mountIcon?: (el: HTMLElement, icon: IconRef, px: number) => Disposable;
  /**
   * Renders the card's runtime-field form into `el` (spec 03-views §3.4); absent = renders nothing.
   */
  readonly mountFields?: (el: HTMLElement) => Disposable;
  /** Dev builds warn when a view calls a `ctx` function after its unmount (rule 4). */
  readonly dev?: boolean;
  /** The `app` channel of an iframe type's full view (spec 02-card-types §5), for one mount. */
  readonly app?: (id: CardId, signal: AbortSignal) => AppBridge;
  /** The channel of an assistant type's full view (spec 08-assistant §1). */
  readonly assistant?: AssistantBridge;
  /** The backend's blob store for full views (decision 164); absent without a backend. */
  readonly blobs?: BlobAccess;
  /** The shell's activity feed for activity cards' thumbnail and full views (decision 187). */
  readonly activity?: ActivityFeed;
  /** Told of every view failure the shell shows (spec 09-architecture §5 `onError`). */
  readonly onViewError?: (error: unknown, info: ErrorInfo) => void;
  /**
   * Shows the shell's confirmation for `ctx.confirm` (spec 03-views §1.7); `signal` aborts at
   * unmount, when the shell closes it. Absent = `ctx.confirm` resolves false.
   */
  readonly confirm?: (request: ConfirmOptions, signal: AbortSignal) => Promise<boolean>;
  /**
   * Shows the shell's picker under `anchor` for `ctx.pick` (spec 03-views §1.7); `signal` as for
   * `confirm`. Absent = `ctx.pick` resolves null.
   */
  readonly pick?: (
    anchor: HTMLElement,
    options: PickOptions,
    signal: AbortSignal,
  ) => Promise<PickValue | null>;
  /**
   * Takes a hold on the mount's page holds for `ctx.holdPage` (spec 05-shell §1.5); absent = no-op.
   */
  readonly hold?: (reason: string) => PageHold;
}

/** One mount's context source. */
export interface ContextBuilder<C> {
  /**
   * The context for `state`: the previous object when nothing it shows changed; undefined once
   * the card is gone.
   */
  readonly build: (state: WorkspaceState) => C | undefined;
  /** Same object for the life of the mount. */
  readonly signal: AbortSignal;
  /**
   * Ends the mount at once: the signal aborts and every function returns the refusal `unmounted`
   * (the child mounts return a no-op disposable). The host
   * calls it right after the view's `unmount()` returns (spec 03-views §1 rule 4), so calls the
   * view makes during `unmount` (a final `setData`) still take effect.
   */
  readonly close: () => void;
}

const NO_PATH: readonly PathEntry[] = [];
const NO_SUMMARY: Summary = {};
const NO_CHILDREN: readonly ChildSummary[] = [];

/** A debug card's modes while none is on. */
const NO_DEBUG: readonly DebugMode[] = [];

/** An approvals card's persistent approvals while none is set. */
const NO_APPROVALS: readonly string[] = [];

const UNMOUNTED = refuse("unmounted", "The card's view is unmounted");

const NOT_JSON = refuse("invalidArguments", "The data is not JSON", {
  details: "The data is not JSON",
});

const NOOP_DISPOSABLE: Disposable = { unmount: () => undefined };

function isUpdater(value: unknown): value is DataUpdater<unknown> {
  return typeof value === "function";
}

/** `next` as a frozen tile box: `previous` itself when every value is the same. */
function keptTile(previous: TileBox | undefined, next: TileBox | undefined): TileBox | undefined {
  if (!next || jsonEqual(previous, next)) return next && previous;
  return Object.freeze({ ...next, safe: Object.freeze({ ...next.safe }) });
}

/** Whether `a` and `b`, of the same shape, hold the same values by identity. */
function sameValues<T extends object>(a: T, b: T): boolean {
  return (Object.keys(a) as (keyof T)[]).every((key) => a[key] === b[key]);
}

const unknownTool = (tool: string) => refuse("unknownTool", `Unknown tool ${tool}`, { tool });

/** `missing` when `error` says the registry has no such tool; any other error is thrown on. */
function unregistered(error: unknown, missing: Refusal): Refusal {
  if (!(error instanceof ToolNotFoundError)) throw error;
  return missing;
}

/** What a tool returned: its structured content (null without any), else its refusal. */
function contentOf(result: ToolResult): JsonValue | Refusal {
  const outcome = resultOutcome(result);
  return outcome === true ? (result.structuredContent ?? null) : outcome;
}

/**
 * A context builder for card `id` at `size`; `onError` gets what the view reports through
 * `ctx.reportError` while the mount is open (default: logged). The returned functions keep their
 * identity for the life of the mount; `setData` with an updater reads the card's data at call time.
 * Each returns its outcome as a value (spec 03-views §1): `true` or what it made, else the refusal
 * (`unknownTool` for a shell tool no shell registered, e.g. `ui.card.beginRename` headless: a card
 * `addChild` made with `rename` stays added); after `close` the refusal `unmounted` (and a dev
 * warning). The shell prompts are the exception (spec 03-views §1.7): `confirm` resolves false and
 * `pick` null when the host has none, for an invalid request, and after `close` (an open one too);
 * the holds `holdPage` took are released at `close`.
 */
export function contextBuilderFor<S extends keyof ContextBySize>(
  host: ContextHost,
  id: CardId,
  size: S,
  onError: (error: unknown) => void = console.error,
): ContextBuilder<ContextBySize[S]> {
  const { store, registry } = host;
  const workspaceId = registry.activeWorkspace() ?? "";
  const controller = new AbortController();
  const { signal } = controller;
  const reportError = (error: unknown): void => {
    if (!signal.aborted) onError(error);
  };
  const alive = (name: string): boolean => {
    if (!signal.aborted) return true;
    if (host.dev) console.warn(`ctx.${name} after unmount (${id})`);
    return false;
  };
  const callSync = (
    tool: string,
    args: JsonObject,
    missing = unknownTool(tool),
  ): JsonValue | Refusal => {
    try {
      return contentOf(registry.callToolSync(tool, args, "ui"));
    } catch (error) {
      return unregistered(error, missing);
    }
  };
  const callAs = async (
    caller: "ui" | `card:${CardId}`,
    tool: string,
    args: JsonObject,
  ): Promise<ToolResult | Refusal> => {
    try {
      return await registry.callTool(tool, args, caller);
    } catch (error) {
      return unregistered(error, unknownTool(tool));
    }
  };
  const call = (tool: string, args: JsonObject): true | Refusal => {
    const result = callSync(tool, args);
    return isRefusal(result) ? result : true;
  };
  /** `ctx.<name>` as a call of `tool` with the arguments `args` makes of its own. */
  const bound =
    <A extends unknown[] = []>(
      name: string,
      tool: string,
      args: (...given: A) => JsonObject = () => ({}),
    ) =>
    (...given: A): true | Refusal =>
      alive(name) ? call(tool, args(...given)) : UNMOUNTED;
  const onItem = (cardId: CardId) => ({ cardId });

  const navigate = bound("navigate", "workspace.nav.focus", onItem);
  const zoomOut = bound("zoomOut", "workspace.nav.zoomOut");
  const setData = (next: unknown): true | Refusal => {
    if (!alive("setData")) return UNMOUNTED;
    const current = selectNode(store.getState().tree, id)?.data;
    const value = isUpdater(next) ? next(current) : next;
    if (!isJsonValue(value)) return NOT_JSON;
    const outcome = call("workspace.card.setData", { cardId: id, data: value });
    if (outcome !== true && outcome.code === "readOnly" && host.dev) {
      console.warn(`ctx.setData on a read-only card (${id}): not saved`);
    }
    return outcome;
  };
  const callAction = (name: string, args: JsonValue): JsonValue | Refusal => {
    if (!alive("callAction")) return UNMOUNTED;
    const node = selectNode(store.getState().tree, id);
    if (!node) return NOT_FOUND;
    if (!isPlainObject(args)) {
      const reason = "Action arguments must be an object";
      return refuse("invalidArguments", reason, { details: reason });
    }
    const missing = refuse("noAction", `${node.type} cards have no action ${name}`, { name });
    return callSync(actionToolName(node.type, name), { ...args, cardId: id }, missing);
  };
  const addChild = (type?: string, data?: unknown, options?: AddChildOptions): CardId | Refusal => {
    if (!alive("addChild")) return UNMOUNTED;
    if (data !== undefined && !isJsonValue(data)) return NOT_JSON;
    const created = callSync("workspace.card.create", createArgs(id, type, data, options?.title));
    if (isRefusal(created)) return created;
    if (!conforms(CREATE_OUTPUT, created)) return refuse("failed", "No card id returned");
    if (options?.rename) call("ui.card.beginRename", { cardId: created.id });
    return created.id;
  };
  const restore = bound("bin.restore", "workspace.card.restore", onItem);
  const remove = bound("bin.remove", "workspace.card.delete", onItem);
  const empty = bound("bin.empty", "workspace.trash.empty");
  const setSingleKeys = bound("singleKeys.set", "ui.singleKeys.set", (on: boolean) => ({ on }));
  const setDebug = bound("debug.set", "ui.debug.set", (mode: DebugMode, on: boolean) => ({
    mode,
    on,
  }));
  const debugTools = (): readonly ToolDescriptor[] =>
    alive("debug.tools") ? registry.listTools("ui") : [];
  const runDebug = async (tool: string, args: unknown): Promise<ToolResult | Refusal> => {
    if (!alive("debug.run")) return UNMOUNTED;
    if (!isPlainObject(args) || !isJsonValue(args)) return NOT_JSON;
    return callAs("ui", tool, args);
  };
  const debugSwitch = (modes: readonly DebugMode[]): DebugSwitch =>
    Object.freeze({ modes, set: setDebug, tools: debugTools, run: runDebug });
  const setApproval = (name: string, allowed: boolean) =>
    bound(name, "ui.toolApprovals.set", (key: string, scope: "session" | "always") => ({
      key,
      scope,
      allowed,
    }));
  const approvalsSwitch: ApprovalsSwitch = Object.freeze({
    list: () => {
      if (!alive("approvals.list")) return UNMOUNTED;
      const list = callSync("ui.toolApprovals.list", {});
      return isPlainObject(list)
        ? (list as unknown as ToolApprovalsList | Refusal)
        : refuse("failed", "No tool approvals list returned");
    },
    revoke: setApproval("approvals.revoke", false),
    grant: setApproval("approvals.grant", true),
    permissions: () => {
      if (!alive("approvals.permissions")) return UNMOUNTED;
      const result = callSync("ui.toolPermissions.list", {});
      if (isRefusal(result)) return result;
      const rows = isPlainObject(result) ? result["rows"] : undefined;
      return Array.isArray(rows) ? rows : refuse("failed", "No tool permissions returned");
    },
  });
  const notify = (notice: NoticeInput): string | Refusal => {
    if (!alive("notify")) return UNMOUNTED;
    if (!isJsonValue(notice)) return NOT_JSON;
    const made = callSync("ui.notify", { ...(notice as JsonObject), cardId: id });
    if (isRefusal(made)) return made;
    return stringProp(made, "id") ?? refuse("failed", "No notice id returned");
  };
  const callProvision = async (
    tool: string,
    args: JsonObject = {},
  ): Promise<JsonValue | Refusal> => {
    if (!alive("call")) return UNMOUNTED;
    if (!isPlainObject(args) || !isJsonValue(args)) return NOT_JSON;
    const caller = `card:${id}` as const;
    const descriptor = registry.listTools(caller).find((t) => t.name === tool);
    const result = await callAs(caller, tool, withOwnCard(descriptor, args, id) as JsonObject);
    return isRefusal(result) ? result : contentOf(result);
  };
  const policy = () => {
    const node = selectNode(store.getState().tree, id);
    return (node && getCardType(node.type)?.functions) ?? undefined;
  };
  const querier = cardQuerier({
    get policy() {
      return policy();
    },
  });
  const runQuery = (query: CardQuery): CardQueryResult | Refusal => {
    const { tree } = store.getState();
    return querier(tree, readScopeOf(tree, id), query, id);
  };
  /**
   * Whether `target` may be read outside the scope (decision 153): undefined when this card does
   * not reference it; else whether the session holds a grant on it (always, without roles).
   */
  const reach = (state: WorkspaceState) => (target: CardId) => {
    if (!selectCardRefs(state.tree, id).includes(target)) return undefined;
    if (!state.sync?.access) return true;
    return !!selectNode(state.tree, target) && selectRole(state, target) !== null;
  };
  const read = (target: CardId): CardRead | Refusal => {
    if (!alive("read")) return UNMOUNTED;
    const state = store.getState();
    return readCard(state.tree, readScopeOf(state.tree, id), target, reach(state));
  };
  const resolve = (ref: CardRef): RefRead => resolveRef(store.getState(), ref);
  const evaluateValue = (value: JsonValue): JsonValue => {
    const rule = policy();
    return evaluate(value, { now: summaryNow(), ...(rule ? { policy: rule } : {}) });
  };
  const query = (q: CardQuery): CardQueryResult | Refusal =>
    alive("query") ? runQuery(q) : UNMOUNTED;
  const watch = (
    q: CardQuery,
    listener: (result: CardQueryResult | Refusal) => void,
  ): (() => void) => {
    if (!alive("watch")) return () => undefined;
    let last = runQuery(q);
    const off = store.subscribe(() => {
      const next = runQuery(q);
      if (next === last) return;
      last = next;
      listener(next);
    });
    const stop = () => {
      off();
      signal.removeEventListener("abort", stop);
    };
    signal.addEventListener("abort", stop);
    return stop;
  };
  const beginRename = bound("beginRename", "ui.card.beginRename", () => ({ cardId: id }));
  const mountLayout = (el: HTMLElement, spec: LayoutSpec): Disposable => {
    if (!alive("mountLayout")) return NOOP_DISPOSABLE;
    const problem = layoutSpecProblem(spec);
    if (problem === undefined) return host.mountLayout(el, spec);
    if (host.dev) console.warn(`ctx.mountLayout (${id}): ${problem}`);
    return NOOP_DISPOSABLE;
  };
  const mountChildGrid = (el: HTMLElement): Disposable =>
    alive("mountChildGrid")
      ? host.mountLayout(el, { source: "children", layout: "grid" })
      : NOOP_DISPOSABLE;
  const mountChildIcons = (el: HTMLElement) =>
    alive("mountChildIcons") ? host.mountChildIcons(el) : NOOP_DISPOSABLE;
  const renderTile = (el: HTMLElement, target: CardId): Disposable =>
    alive("renderTile") && host.renderTile ? host.renderTile(el, target) : NOOP_DISPOSABLE;
  const mountIcon = (el: HTMLElement, icon: IconRef, px = 16): Disposable =>
    alive("mountIcon") && host.mountIcon ? host.mountIcon(el, icon, px) : NOOP_DISPOSABLE;
  const mountFields = (el: HTMLElement): Disposable =>
    alive("mountFields") && host.mountFields ? host.mountFields(el) : NOOP_DISPOSABLE;
  const confirm = async (request: ConfirmOptions): Promise<boolean> => {
    if (!alive("confirm") || !host.confirm) return false;
    const problem = confirmProblem(request);
    if (problem !== undefined) {
      if (host.dev) console.warn(`ctx.confirm (${id}): ${problem}`);
      return false;
    }
    try {
      return (await host.confirm(request, signal)) && !signal.aborted;
    } catch (error) {
      console.error(error);
      return false;
    }
  };
  const pick = async <V extends PickValue>(
    anchor: HTMLElement,
    options: PickOptions<V>,
  ): Promise<V | null> => {
    if (!alive("pick") || !host.pick) return null;
    const problem = pickProblem(options);
    if (problem !== undefined) {
      if (host.dev) console.warn(`ctx.pick (${id}): ${problem}`);
      return null;
    }
    try {
      const answer = await host.pick(anchor, options, signal);
      return signal.aborted ? null : pickedValue(options, answer);
    } catch (error) {
      console.error(error);
      return null;
    }
  };
  const holds = new Set<PageHold>();
  const holdPage = (reason: string): PageHold => {
    if (!alive("holdPage") || !host.hold) return NO_HOLD;
    const taken = host.hold(reason);
    const hold: PageHold = {
      release: () => {
        if (holds.delete(hold)) taken.release();
      },
    };
    holds.add(hold);
    return hold;
  };
  signal.addEventListener("abort", () => {
    for (const hold of [...holds]) hold.release();
  });

  const hostBlobs = host.blobs;
  const blobs: BlobAccess | undefined = hostBlobs && {
    available: hostBlobs.available,
    maxBytes: hostBlobs.maxBytes,
    upload: (file) => (alive("blobs.upload") ? hostBlobs.upload(file) : Promise.resolve(UNMOUNTED)),
    read: (blobId) => (alive("blobs.read") ? hostBlobs.read(blobId) : Promise.resolve(UNMOUNTED)),
  };

  let bridge: AppBridge | undefined;
  const appOf = (type: string): AppBridge | undefined =>
    size === "full" && host.app && getCardType(type)?.iframe
      ? (bridge ??= host.app(id, signal))
      : undefined;

  let tile: TileBox | undefined;
  /** Everything the context shows of `state`; the same values give the same context. */
  const look = (state: WorkspaceState, node: CardNode, meta: CardMeta) => {
    const { tree, ui } = state;
    const { type } = node;
    const full = size === "full";
    const icon = size === "icon";
    const isBin = type === TRASH_TYPE || isArchiveType(type);
    const isApprovals = full && type === APPROVALS_TYPE;
    tile = size === "thumbnail" ? keptTile(tile, host.tile?.()) : undefined;
    return {
      meta,
      mode: selectThemeMode(state),
      summary: icon ? NO_SUMMARY : selectSummary(tree, id),
      children: icon ? NO_CHILDREN : selectChildSummaries(tree, id),
      path: full ? selectPathEntries(state, id) : NO_PATH,
      data: full ? node.data : undefined,
      link: icon ? undefined : selectLinkTarget(tree, id),
      items: !icon && isBin ? selectBinView(tree, id) : undefined,
      highlight: full && ui.focusId === id ? ui.binItem : undefined,
      app: appOf(type),
      assistant: full && getCardType(type)?.assistant ? host.assistant : undefined,
      activity: !icon && type === ACTIVITY_TYPE ? host.activity : undefined,
      tile,
      singleKeys: full && type === SHORTCUTS_TYPE ? ui.singleKeys !== false : undefined,
      debug: full && type === DEBUG_TYPE ? (ui.debugModes ?? NO_DEBUG) : undefined,
      approvals: isApprovals ? (ui.toolApprovals ?? NO_APPROVALS) : undefined,
      sessionApprovalsRev: isApprovals ? registry.sessionApprovalsRevision() : undefined,
      readOnly: full && selectReadOnly(state, id),
      fields: full && !!host.mountFields && !!cardFieldSchema(tree, id),
    };
  };

  let last: { seen: ReturnType<typeof look>; ctx: ContextBySize[S] } | undefined;

  const build = (state: WorkspaceState): ContextBySize[S] | undefined => {
    const meta = selectCardMeta(state.tree, id);
    const node = selectNode(state.tree, id);
    if (!meta || !node) return undefined;
    const seen = look(state, node, meta);
    if (last && sameValues(last.seen, seen)) return last.ctx;
    const { summary, children, items, highlight, singleKeys, debug } = seen;
    const base = {
      id,
      workspaceId,
      meta,
      theme: Object.freeze({ mode: seen.mode }),
      signal,
      navigate,
      zoomOut,
      reportError,
      notify,
      call: callProvision,
    };
    const shown = {
      ...base,
      summary,
      children,
      callAction,
      read,
      query,
      watch,
      resolve,
      evaluate: evaluateValue,
      renderTile,
      mountIcon,
      ...(seen.link ? { link: seen.link } : {}),
      ...(seen.activity ? { activity: seen.activity } : {}),
    };
    const binFull = items && {
      items,
      ...(highlight === undefined ? {} : { highlight }),
      restore,
      remove,
      ...(node.type === TRASH_TYPE ? { empty } : {}),
    };
    const bySize: ContextBySize = {
      icon: { ...base, size: "icon" },
      thumbnail: {
        ...shown,
        size: "thumbnail",
        mountChildIcons,
        ...(seen.tile ? { tile: seen.tile } : {}),
        ...(items ? { bin: { items } } : {}),
      },
      full: {
        ...shown,
        size: "full",
        ...(binFull ? { bin: binFull } : {}),
        ...(seen.app ? { app: seen.app } : {}),
        ...(seen.assistant ? { assistant: seen.assistant } : {}),
        ...(blobs ? { blobs } : {}),
        ...(singleKeys === undefined
          ? {}
          : { singleKeys: Object.freeze({ on: singleKeys, set: setSingleKeys }) }),
        ...(debug === undefined ? {} : { debug: debugSwitch(debug) }),
        ...(seen.approvals === undefined ? {} : { approvals: approvalsSwitch }),
        readOnly: seen.readOnly,
        path: seen.path,
        data: seen.data,
        setData,
        addChild,
        beginRename,
        mountChildGrid,
        mountLayout,
        ...(seen.fields ? { mountFields } : {}),
        confirm,
        pick,
        holdPage,
      },
    };
    const ctx = bySize[size];
    Object.freeze(ctx);
    last = { seen, ctx };
    return ctx;
  };

  return {
    build,
    signal,
    close: () => controller.abort(),
  };
}
