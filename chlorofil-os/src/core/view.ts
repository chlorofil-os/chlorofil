/**
 * Card view contract (spec 03-views §1): a card type renders through DOM-level mount functions, so
 * a view can be written in any framework or none. No framework imports; DOM types only. Every `ctx`
 * function returns its outcome as a value: what it made (or `true`), or the `Refusal` (spec
 * 07-commands §2); none throws. After unmount each returns the refusal `unmounted` (rule 4).
 */
import type { AppInputMethod } from "./assistant/appInbox";
import type { AssistantBridge } from "./assistant/provider";
import type { BlobInfo } from "./blobs";
import { type CanvasPosition, canvasOptionsProblem } from "./canvas";
import type { ToolDescriptor, ToolResult } from "./commandTypes";
import type { AppToolDecl } from "./iframeCardType";
import type { JsonObject, JsonValue } from "./jsonSchema";
import type { LinkTarget } from "./links";
import type { CardId, CardRef, DebugMode, NoticeLevel, ThemeMode, WorkspaceId } from "./model";
import type { PageHold } from "./pageHold";
import type { PathEntry } from "./pathContext";
import type { CardQuery, CardQueryResult, CardRead, FieldRef, SortKey } from "./query";
import { META_FIELDS, queryProblem } from "./query";
import { isPlainObject } from "./jsonSchema";
import type { RefRead } from "./refs";
import type { Refusal } from "./refusal";
import type { CardMeta, ChildSummary, IconRef, Summary } from "./registry";
import type { ResourceContents } from "./resources";
import {
  gridOptionsProblem,
  type TileFit,
  type TilePacking,
  type TileShape,
  type TileSpan,
  type TileSpanLayer,
} from "./tiles";
import type { ToolPermissionRow } from "./toolPermissions";
import type { BinItem } from "./trash";

/**
 * `data-chlorofil-card` names the card on its view container (rule 1, with `data-size`) and on the
 * shell's frame around it (stage, tile, icon tile; without `data-size`). Inbound DOM events take
 * the nearest element with it on the event path as their owner (spec 09-architecture §6).
 */
export const CARD_ATTR = "data-chlorofil-card";
/** Only on view containers: the size the view is mounted at. */
export const SIZE_ATTR = "data-size";
/** On the dock's frame (spec 05-shell §1.4), with the docked card's id. */
export const DOCK_ATTR = "data-docked-card";
/**
 * On the dock's frame beside `DOCK_ATTR` (spec 05-shell §1.4, decision 239): `side` or `bottom`,
 * where the shell put the dock. A full view reads it off its nearest ancestor to lay itself out
 * for a tall, narrow column or a low, wide row.
 */
export const DOCK_POSITION_ATTR = "data-dock-position";
/**
 * On any element, in a shell frame or a card view of any framework: the shell's themed tooltip
 * shows its value on hover and keyboard focus (spec 05-shell §6.4, decision 195). The shells' own
 * icon buttons carry it in place of a native `title`.
 */
export const TIP_ATTR = "data-chlorofil-tip";

export type CardSize = "icon" | "thumbnail" | "full";

/**
 * Method syntax on purpose: a view of a narrower context (`FullContext<NoteData>`) must be
 * storable where the registry keeps views of `FullContext<unknown>`.
 */
export interface CardView<C> {
  mount(container: HTMLElement, ctx: C): CardViewHandle<C>;
}

export interface CardViewHandle<C> {
  update(ctx: C): void;
  unmount(): void;
}

export interface Disposable {
  unmount(): void;
}

/**
 * The theme in effect (`ui.theme`, `system` resolved: `selectThemeMode`), as the `dark` class on
 * `<html>`; token values are CSS custom properties.
 */
export interface ThemeContext {
  readonly mode: ThemeMode;
}

/** Fields every size gets. Function fields keep their identity for the life of the mount. */
export interface BaseContext {
  readonly id: CardId;
  /**
   * The workspace the card belongs to (decision 299), so an application tags its domain requests
   * without reading the URL; `""` in a view mounted on a registry without workspaces (a test host).
   */
  readonly workspaceId: WorkspaceId;
  readonly meta: CardMeta;
  readonly theme: ThemeContext;
  /** Same object for the life of the mount; aborted after unmount. */
  readonly signal: AbortSignal;
  /** `workspace.nav.focus`: zoom in or jump (spec 05-shell §2.1). */
  readonly navigate: (id: CardId) => true | Refusal;
  /** `workspace.nav.zoomOut` (spec 05-shell §2.1); the refusal `atTop` at root. */
  readonly zoomOut: () => true | Refusal;
  /**
   * Reports a render failure after `mount` or `update` returned (spec 03-views §1 rule 5: a
   * framework that renders later, such as Lit or a Vue update): the host shows the same
   * failed-to-render fallback with Reload as for a throw. Ignored after unmount and after the first
   * failure.
   */
  readonly reportError: (error: unknown) => void;
  /**
   * `ui.notify` about this card (spec 05-shell §5): a toast in the shell; the new notice's id, or
   * the refusal (`unknownTool` without a shell).
   */
  readonly notify: (notice: NoticeInput) => string | Refusal;
  /**
   * A provision tool call (decisions 111, 306, spec 07-commands §4): `workspace.notify`,
   * `workspace.notify.batch`, `workspace.notify.cancel` or `workspace.people.list`, as caller
   * `card:<id>`, scoped to this
   * card (`cardId` defaults to it where the tool takes one). Resolves to the tool's
   * `structuredContent` (null when it has none), else the refusal: `notExposed` for any other
   * tool, `outsideScope` for another card, `declined` when the user declines a confirmation,
   * `unknownTool` when no shell registered it.
   */
  readonly call: (tool: string, args?: JsonObject) => Promise<JsonValue | Refusal>;
}

/** What `ctx.notify` posts: a level, the text and an optional action (a registry call). */
export interface NoticeInput {
  readonly level: NoticeLevel;
  readonly text: string;
  readonly action?: { readonly label: string; readonly tool: string; readonly args?: JsonObject };
  readonly sticky?: boolean;
}

/**
 * What a host's `onError` learns of a failure it shows (spec 09-architecture §5): `view`, a card
 * view that threw, reported an error or failed to load (with its card, type and size); `boot`, a
 * workspace that could not be loaded.
 */
export interface ErrorInfo {
  readonly phase: "view" | "boot";
  readonly cardId?: CardId;
  readonly type?: string;
  readonly size?: CardSize;
}

export interface IconContext extends BaseContext {
  readonly size: "icon";
}

/**
 * The read provision (spec 03-views §1, 04-facts-query §3, decisions 112, 137–140), on thumbnails
 * and full views: other cards' metas and summaries (with `facts`) inside the card's read scope (its
 * own subtree, or its parent's for a type with `readScope: "parent"`); never their `data`.
 * Selectors over the workspace state, not registry calls: synchronous, not logged, nothing to
 * confirm. After unmount each returns the refusal `unmounted` (`watch` a no-op unsubscribe).
 */
export interface ReadContext {
  /**
   * One card: `notFound`, `outsideScope`, or `alreadyInTrash` for a card in trash. A card outside
   * the scope that this card references is read with a grant on it (decision 153).
   */
  readonly read: (id: CardId) => CardRead | Refusal;
  /**
   * The cards in scope that match `query`, outline order, without this card and the scope root;
   * the same object while nothing in it changed. `invalidArguments` for a malformed query,
   * `outsideScope` for an `under` outside the scope.
   */
  readonly query: (query: CardQuery) => CardQueryResult | Refusal;
  /**
   * Calls `listener` with `query`'s new result whenever a workspace change changes it (not
   * at once); returns the unsubscribe, also run at unmount.
   */
  readonly watch: (
    query: CardQuery,
    listener: (result: CardQueryResult | Refusal) => void,
  ) => () => void;
  /**
   * A reference resolved (spec 04-facts-query §4, decision 151): `ok` with the target's read,
   * `inBin`, `missing` or `noAccess`; the read scope does not apply, grants do.
   */
  readonly resolve: (ref: CardRef) => RefRead;
  /**
   * `value` with its function references evaluated (spec 02-card-types §2.5, decision 160) under
   * this card's type policy; the same value when it holds none.
   */
  readonly evaluate: (value: JsonValue) => JsonValue;
  /**
   * Renders card `id`'s tile inline into `el` (spec 03-views §1.6, decision 168): its icon and
   * title in a shell frame, activating it navigates there; a reference that does not resolve
   * (`inBin`, `missing`, `noAccess`) shows its state instead. For rich-text reference tokens.
   */
  readonly renderTile: (el: HTMLElement, id: CardId) => Disposable;
  /**
   * Draws `icon` (a card type's icon, an action's) at `px` (default 16) into `el` the way the shell
   * draws icons (decision 220): the React shell's icon set, the Web Components host's
   * `iconResolver`; inline `{ svg }` sanitised. Decorative (`aria-hidden`). So a framework-free
   * view shows any card's icon without bundling an icon library.
   */
  readonly mountIcon: (el: HTMLElement, icon: IconRef, px?: number) => Disposable;
}

/**
 * A thumbnail's tile (decision 215, spec 03-views §1.1): its resolved span in grid units and the px
 * box its view container has, measured by the shell (whole px; until the first measurement the
 * shell's estimate for the span). Read-only; a new one comes with a new `ctx` when any value
 * changes.
 */
export interface TileBox extends TileSpan {
  readonly width: number;
  readonly height: number;
  /** The tile's resolved shape (decision 258). */
  readonly shape: TileShape;
  /**
   * The shape's safe box (decision 258): px in from each edge of the tile's frame; the view box
   * lies inside it. All 0 for `rect`.
   */
  readonly safe: {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  };
  /** The grid's active breakpoint the span was resolved at (decision 260); `base` without any. */
  readonly breakpoint: string;
}

/**
 * No `data`: a card that is not focused renders from its summary alone (spec 02-card-types §1.1).
 */
export interface ThumbnailContext extends BaseContext, ReadContext {
  readonly size: "thumbnail";
  readonly summary: Summary;
  readonly children: readonly ChildSummary[];
  /**
   * The tile the thumbnail renders in (decision 215): span and view box, so a view shows as much
   * as fits. Absent outside a tile frame (a leaf's thumbnail in a layout row, a host that feeds
   * none).
   */
  readonly tile?: TileBox;
  /** The shell renders the child icons that fit the tile into `el` (spec 05-shell §10). */
  readonly mountChildIcons: (el: HTMLElement) => Disposable;
  /** As on `FullContext`, e.g. tick a task from its parent's grid. */
  readonly callAction: (name: string, args: JsonValue) => JsonValue | Refusal;
  /**
   * Link cards only (spec 04-facts-query §6): the target's `RefRead` (with its home path when `ok`,
   * the trash a Delete moves the link to when `missing`).
   */
  readonly link?: LinkTarget;
  /** Bin cards only: the trash and every card whose type has `archive: true` (decision 159). */
  readonly bin?: BinItems;
  /** Activity cards only (decision 187): the shell's feed of recent changes. */
  readonly activity?: ActivityFeed;
}

/**
 * The device's single-character shortcuts switch (spec 05-shell §6.2, WCAG 2.1.4) for a shortcuts
 * card's full view: `on` unless turned off (`ui.singleKeys`); `set` calls `ui.singleKeys.set` as
 * the user, the new context showing the result.
 */
export interface SingleKeysSwitch {
  readonly on: boolean;
  readonly set: (on: boolean) => true | Refusal;
}

/**
 * The debug card's full view tools (decision 216): `modes` the device's debug modes that are on
 * (`ui.debugModes`); `set` calls `ui.debug.set` as the user, the new context showing the result;
 * `tools` the command registry's tools callable as the user (caller `ui`, spec 07-commands §4),
 * and `run` calls one with JSON arguments as the user, resolving to its result or a refusal
 * (`unknownTool`, `notJson`).
 */
export interface DebugSwitch {
  readonly modes: readonly DebugMode[];
  readonly set: (mode: DebugMode, on: boolean) => true | Refusal;
  readonly tools: () => readonly ToolDescriptor[];
  readonly run: (tool: string, args: unknown) => Promise<ToolResult | Refusal>;
}

/** Pre-approved `<CallerKind>:<tool>` keys returned by `ui.toolApprovals.list` (decision 265). */
export interface ToolApprovalsList {
  readonly policy: readonly string[];
  readonly session: readonly string[];
  readonly always: readonly string[];
}

/**
 * The tool approvals card's full view tools (decision 265, 273): `list` calls
 * `ui.toolApprovals.list`, `revoke` and `grant` call `ui.toolApprovals.set` with `allowed` false or
 * true, and `permissions` calls `ui.toolPermissions.list` (spec 07-commands §4.3), all as caller
 * `ui`.
 */
export interface ApprovalsSwitch {
  readonly list: () => ToolApprovalsList | Refusal;
  readonly revoke: (key: string, scope: "session" | "always") => true | Refusal;
  readonly grant: (key: string, scope: "session" | "always") => true | Refusal;
  readonly permissions: () => readonly ToolPermissionRow[] | Refusal;
}

/** A bin's items (spec 03-views §1, 01-model §4), newest first. */
export interface BinItems {
  readonly items: readonly BinItem[];
}

/**
 * A bin card's full view only (spec 03-views §1, DS §3.11): its items, the one to highlight (a
 * focus on a binned card was redirected here, `ui.binItem`), and the bin tools on an item:
 * `restore` (`workspace.card.restore`), `remove` (`workspace.card.delete`, for good) and, on the
 * trash only, `empty` (`workspace.trash.empty`). The view asks for confirmation before `remove`
 * and `empty`.
 */
export interface BinContext extends BinItems {
  readonly highlight?: CardId;
  readonly restore: (id: CardId) => true | Refusal;
  readonly remove: (id: CardId) => true | Refusal;
  readonly empty?: () => true | Refusal;
}

/** Who made a change: the user (`ui`), the assistant, an external agent, an app, the backend. */
export type ActorKind = "user" | "assistant" | "external" | "app" | "system";

/** One change of an activity feed (spec 05-shell §5.2), newest first. */
export interface ActivityEntry {
  readonly id: string;
  /** ISO time. */
  readonly at: string;
  readonly actor: { readonly kind: ActorKind; readonly id?: string; readonly name?: string };
  readonly tool?: string;
  /** What happened: the tool's title for a local entry, the server's summary for a remote one. */
  readonly summary: string;
  /** The cards it touched, with the title they had then. */
  readonly cards: readonly { readonly id: CardId; readonly title: string }[];
  /** This device's audit entry for it, when there is one. */
  readonly auditId?: string;
  /** `workspace.undo` with `auditId` would reverse it now. */
  readonly undoable: boolean;
}

/**
 * Where recent changes are read from (spec 05-shell §5.2): this device's audit log, or a backend's
 * activity feed.
 */
export interface ActivitySource {
  /** The newest `limit` changes, newest first. */
  readonly list: (limit: number) => Promise<readonly ActivityEntry[]>;
  /** Called whenever the list may have changed; returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
}

/**
 * The activity card's feed (spec 03-views §1, decision 187), the shell's: the source the shell
 * reads now, and `undo` of an entry (`workspace.undo` with its `auditId`, caller `ui`), refused
 * `nothingToUndo` for an entry without one.
 */
export interface ActivityFeed extends ActivitySource {
  readonly undo: (entry: ActivityEntry) => Promise<true | Refusal>;
}

/**
 * `ctx.addChild`'s options: `title` names the new card and turns its auto-naming off; `rename`
 * then starts its in-place title edit, as Plus does (spec 05-shell §4.2, `ui.card.beginRename`; a
 * refused rename leaves the card added).
 */
export interface AddChildOptions {
  readonly title?: string;
  readonly rename?: boolean;
}

/**
 * A call of one of an app card's tools by another caller, after it ran (spec 02-card-types §5.2).
 */
export interface AppToolCall {
  /** The action's name, without `card.<type>.`. */
  readonly name: string;
  /** Without `cardId`. */
  readonly args: JsonObject;
  readonly result: ToolResult;
}

/**
 * A call of one of an app card's tools by another caller while it waits for the confirmation
 * dialog (spec 02-card-types §5.2): `cancelled` resolves with the reason when it does not run
 * (declined, or refused after the dialog), with null when it runs (then an `AppToolCall` follows).
 */
export interface AppPendingCall {
  /** The action's name, without `card.<type>.`. */
  readonly name: string;
  /** Without `cardId`. */
  readonly args: JsonObject;
  readonly cancelled: Promise<string | null>;
}

/**
 * The app host's own wording (spec 02-card-types §5), from the shell's `strings` (their defaults
 * are English).
 */
export interface AppHostWords {
  readonly reload: string;
  readonly notResponding: string;
  /** The frame area of a card without a source. */
  readonly noApp: string;
  /** The title of the `ui/open-link` confirmation. */
  readonly openLink: string;
}

/**
 * An app card's channel to the command registry (spec 02-card-types §5.2–§5.4, §5.6), on the full
 * `ctx` of a type with `iframe`. Every call is made as caller `iframe:<id>`, so its scope is the
 * card itself. The shell builds it (core/browser/appHost.ts); it ends with the mount: after unmount
 * calls reject and the exposed tools are gone.
 */
export interface AppBridge {
  /**
   * The sandbox proxy's origin (spec 02-card-types §5.3); undefined = the opaque-origin single
   * frame.
   */
  readonly sandboxOrigin?: string;
  /** The host's wording, from the shell's `strings`. */
  readonly words: AppHostWords;
  /**
   * Flag `iframe.appTools`: the host lists an app's own tools (`appCapabilities.tools`)
   * and registers them through `exposeTools` while mounted (spec 02-card-types §5.4).
   */
  readonly appTools: boolean;
  /** `tools/list`: the type's tools the frame may call. */
  readonly listTools: () => readonly ToolDescriptor[];
  /** `tools/call`; `cardId` defaults to the card. An unknown tool rejects with `ToolNotFound`. */
  readonly callTool: (name: string, args: JsonObject) => Promise<ToolResult>;
  /** `resources/read`, the card's own resources only; throws a resource error otherwise. */
  readonly readResource: (uri: string) => ResourceContents;
  /** `ui/open-link`: the shell's confirmation, showing the URL. */
  readonly confirmLink: (url: string) => Promise<boolean>;
  /**
   * `chlorofil/notify`: a toast about the card (`ui.notify` with its `cardId`, no action, spec
   * 05-shell §5); false when refused.
   */
  readonly notify: (level: NoticeLevel, text: string) => boolean;
  /**
   * `ui/message` and `ui/update-model-context`: `content` forwarded to the assistant card docked
   * beside the stage whose scope holds this card, as untrusted data for its next turn (spec
   * 02-card-types §5.2); false (dropped) when there is none.
   */
  readonly forward: (method: AppInputMethod, content: JsonValue) => boolean;
  /**
   * Calls of the card's tools by any other caller (tool-input / tool-result). Returns unsubscribe.
   */
  readonly onToolCall: (listener: (call: AppToolCall) => void) => () => void;
  /**
   * Calls of the card's tools by any other caller that wait for confirmation (tool-input-partial,
   * then tool-cancelled when they do not run). Returns unsubscribe.
   */
  readonly onToolPending: (listener: (call: AppPendingCall) => void) => () => void;
  /**
   * Registers `card.<type>.<name>` for each declaration, each call proxied through `run` (spec
   * 02-card-types §5.4, §5.6); a name the type already has is dropped. `untrusted` (an app's own
   * tools): each description goes to callers wrapped as untrusted data of the card (spec
   * 08-assistant §6). Returns the function that unregisters them;
   * they also go with the mount.
   */
  readonly exposeTools: (
    tools: Readonly<Record<string, AppToolDecl>>,
    run: (name: string, args: JsonObject) => Promise<JsonValue>,
    untrusted?: boolean,
  ) => () => void;
}

/**
 * The backend's blob store for a full view (spec 06-persistence-sync §10, decision 164), while the
 * mount stores its workspace on a backend: `available` whether level L5 is advertised now,
 * `maxBytes` its `limits.maxBlobBytes`; `upload` stores the bytes (refused `blobsUnavailable`, or
 * `fileTooLarge` over the limit, before anything is sent) and `read` fetches a blob's bytes
 * (refused `notFound` for an unknown blob, `failed` on any other failure). Neither changes the
 * workspace: the view writes the `BlobInfo` into its data with `setData`.
 */
export interface BlobAccess {
  readonly available: () => boolean;
  readonly maxBytes: () => number | undefined;
  readonly upload: (file: Blob) => Promise<BlobInfo | Refusal>;
  readonly read: (id: string) => Promise<Blob | Refusal>;
}

export interface FullContext<D = unknown> extends BaseContext, ReadContext {
  readonly size: "full";
  /**
   * The caller may only view this card (viewer role, spec 06-persistence-sync §9.3): the view
   * offers no edits and `setData` is refused (`readOnly`, a dev warning). Always false without an
   * L4 backend (spec 06-persistence-sync §5.2).
   */
  readonly readOnly: boolean;
  readonly summary: Summary;
  readonly children: readonly ChildSummary[];
  /** Root..parent, excluding the card itself (spec 04-facts-query §2). */
  readonly path: readonly PathEntry[];
  readonly data: D;
  /**
   * `workspace.card.setData` on this card only (spec 01-model §3); data that is not JSON is the
   * refusal `invalidArguments`. A method for the same reason as `DataUpdater`; call it as
   * `ctx.setData(…)`, its `this` is not used.
   */
  setData(next: D | DataUpdater<D>): true | Refusal;
  /**
   * `card.<type>.<name>` on this card, caller `ui` (spec 07-commands §6): the action's result, or
   * the refusal (`noAction` for a name the type does not have).
   */
  readonly callAction: (name: string, args: JsonValue) => JsonValue | Refusal;
  /**
   * `workspace.card.create` under this card: the new card's id, or the refusal (its code, params
   * and reason, spec 02-card-types §2.1; `invalidArguments` when `data` is not JSON).
   */
  readonly addChild: (type?: string, data?: unknown, options?: AddChildOptions) => CardId | Refusal;
  /**
   * `ui.card.beginRename` on this card: its title on the stage enters edit mode (spec 05-shell
   * §4.3).
   */
  readonly beginRename: () => true | Refusal;
  /**
   * The shell-owned grid of child thumbnails, rendered into `el`: `mountLayout(el, { source:
   * "children", layout: "grid" })`.
   */
  readonly mountChildGrid: (el: HTMLElement) => Disposable;
  /**
   * A shell-owned layout of a set of cards in `el` (spec 03-views §3, decision 154): this card's
   * children or a query's matches in its read scope, as a grid, list, table, board, calendar or
   * timeline. An invalid spec renders nothing (a dev warning).
   */
  readonly mountLayout: (el: HTMLElement, spec: LayoutSpec) => Disposable;
  /**
   * The shell's form of this card's runtime fields (spec 03-views §3.4, decision 166); present only
   * while the parent's `fieldsFor` gives this card's type a schema.
   */
  readonly mountFields?: (el: HTMLElement) => Disposable;
  /** Link cards only (spec 04-facts-query §6): as on `ThumbnailContext`. */
  readonly link?: LinkTarget;
  /** Bin cards only: the trash and every card whose type has `archive: true`. */
  readonly bin?: BinContext;
  /** Activity cards only (decision 187): the shell's feed of recent changes. */
  readonly activity?: ActivityFeed;
  /** Shortcuts cards only (decision 204): this device's single-key shortcuts switch. */
  readonly singleKeys?: SingleKeysSwitch;
  /** Debug cards only (decision 216): this device's debug-mode switches. */
  readonly debug?: DebugSwitch;
  /** Tool approvals cards only (decision 265): pre-approval list and revoke actions. */
  readonly approvals?: ApprovalsSwitch;
  /** Types with `iframe` only (spec 02-card-types §5). */
  readonly app?: AppBridge;
  /** Types with `assistant` only (spec 08-assistant §1). */
  readonly assistant?: AssistantBridge;
  /** While the mount stores its workspace on a backend (decision 164). */
  readonly blobs?: BlobAccess;
  /**
   * The shell's themed confirmation (spec 03-views §1.7, decision 195): Cancel is the default,
   * focused button, Escape and the backdrop cancel. Resolves true only when the user confirms;
   * false when they cancel, when the shell has none, for a request without a `title`, when the
   * view asks again before answering (the older one), and at unmount.
   */
  readonly confirm: (request: ConfirmOptions) => Promise<boolean>;
  /**
   * The shell's themed picker under `anchor` (spec 03-views §1.7, decision 195), in place of a
   * native `<select>`: the chosen item's value; null on Escape, a press outside, Tab, without a
   * shell, for invalid options, when the view picks again before answering, and at unmount.
   */
  readonly pick: <V extends PickValue>(
    anchor: HTMLElement,
    options: PickOptions<V>,
  ) => Promise<V | null>;
  /**
   * Holds the page while this view's work runs (spec 05-shell §1.5, decision 195): the shell
   * shows `reason` in its chrome and asks the browser to confirm leaving. Released by the view, or
   * at unmount; a no-op hold without a shell and after unmount. Work that outlives the view holds
   * through the mount instead (`ChlorofilMount.hold`, spec 09-architecture §5.1).
   */
  readonly holdPage: (reason: string) => PageHold;
}

/** What `ctx.confirm` asks (spec 03-views §1.7): the wording of the shell's confirmation. */
export interface ConfirmOptions {
  readonly title: string;
  readonly message?: string;
  /** Default the shell's `strings.confirm`. */
  readonly confirmLabel?: string;
  /** Default the shell's `strings.cancel`. */
  readonly cancelLabel?: string;
  /** The confirm button in the `destructive` token (a permanent delete, spec 05-shell §4.6). */
  readonly destructive?: boolean;
}

/** An item's value in `ctx.pick`: what the picker resolves to when it is chosen. */
export type PickValue = string | number;

/** One item of `ctx.pick`: its value, label, an optional second line, and whether it is off. */
export interface PickItem<V extends PickValue = PickValue> {
  readonly value: V;
  readonly label: string;
  readonly description?: string;
  /** Shown dimmed, still focusable; choosing it does nothing. */
  readonly disabled?: boolean;
}

/** What `ctx.pick` shows (spec 03-views §1.7). */
export interface PickOptions<V extends PickValue = PickValue> {
  readonly items: readonly PickItem<V>[];
  /** The current value: checked, and focused when the picker opens (else the first item). */
  readonly selected?: V;
  /** The picker's accessible name; default the shell's `strings.pickLabel`. */
  readonly label?: string;
}

/** Why `request` is not a `ctx.confirm` request, or undefined. */
export function confirmProblem(request: unknown): string | undefined {
  if (!isPlainObject(request)) return "the request is not an object";
  if (typeof request["title"] !== "string" || request["title"] === "") {
    return "title must be a non-empty string";
  }
  const texts = ["message", "confirmLabel", "cancelLabel"].filter(
    (key) => request[key] !== undefined && typeof request[key] !== "string",
  );
  if (texts.length > 0) return `${texts.join(", ")} must be a string`;
  if (request["destructive"] !== undefined && typeof request["destructive"] !== "boolean") {
    return "destructive must be a boolean";
  }
  return undefined;
}

/**
 * Why `options` are not `ctx.pick` options, or undefined: no items, an item without a string or
 * finite number value or a string label, two items with one value, or a `label` that is not a
 * string.
 */
export function pickProblem(options: unknown): string | undefined {
  if (!isPlainObject(options)) return "the options are not an object";
  const { items, label } = options;
  if (!Array.isArray(items) || items.length === 0) return "items must be a non-empty list";
  const values = new Set<unknown>();
  for (const item of items as unknown[]) {
    if (!isPlainObject(item)) return "every item must be an object";
    const { value } = item;
    if (typeof value !== "string" && !(typeof value === "number" && Number.isFinite(value))) {
      return "an item's value must be a string or a finite number";
    }
    if (typeof item["label"] !== "string") return "an item's label must be a string";
    if (values.has(value)) return `two items have the value ${String(value)}`;
    values.add(value);
  }
  if (label !== undefined && typeof label !== "string") return "label must be a string";
  return undefined;
}

/**
 * What `ctx.pick` resolves to for the shell's `answer`: the value of an item of `options` that is
 * not disabled, else null.
 */
export function pickedValue<V extends PickValue>(
  options: PickOptions<V>,
  answer: PickValue | null,
): V | null {
  const item = options.items.find((i) => i.value === answer);
  return item && !item.disabled ? item.value : null;
}

/** The layouts a set of cards renders in (spec 03-views §3.1, decisions 154, 209). */
export const LAYOUT_NAMES = [
  "grid",
  "icons",
  "list",
  "table",
  "board",
  "calendar",
  "timeline",
  "tabs",
  "canvas",
] as const;

export type LayoutName = (typeof LAYOUT_NAMES)[number];

/**
 * A value a layout reads off an item (spec 03-views §3): a fact, a meta field, or a runtime field
 * (`{ field }`, children sources only, §3.4).
 */
export type LayoutField = FieldRef | { readonly field: string };

/** A table column: its value, header (default the field's name) and the type action editing it. */
export interface LayoutColumn {
  readonly ref: LayoutField;
  readonly label?: string;
  /** The item type's action a cell edit calls with `{ value }` (spec 03-views §3.2). */
  readonly edit?: string;
}

/**
 * How a layout shows its items (spec 03-views §3). The name `LayoutOptions` of the spec is the
 * shell layout option's here (05-shell §1.2), so this one is `CardLayoutOptions`.
 */
export interface CardLayoutOptions {
  readonly sort?: readonly SortKey[];
  readonly group?: FieldRef;
  /** `table`. */
  readonly columns?: readonly LayoutColumn[];
  /** `board`: the lane value. */
  readonly by?: LayoutField;
  /** `board`: the lanes in order; default the values found, sorted. */
  readonly lanes?: readonly JsonValue[];
  /** `calendar`: the ISO date. */
  readonly date?: LayoutField;
  /** `timeline`: the ISO start and end dates. */
  readonly start?: LayoutField;
  readonly end?: LayoutField;
  /** `board` and `calendar`: the item type's action a drop calls with `{ value }`. */
  readonly dropAction?: string;
  /** `grid` (decision 211): the container's packing, over the mount's `tiles.packing`. */
  readonly packing?: TilePacking;
  /** `grid` (decision 217): the container's row fit, over the mount's `tiles.fit`. */
  readonly fit?: TileFit;
  /** `grid`: column width, row unit and gap in px, over the mount's (`--chlorofil-tile-*`). */
  readonly column?: number;
  readonly row?: number;
  readonly gap?: number;
  /** `grid`: the largest span in this container (1–6), within the mount's. */
  readonly maxCols?: number;
  readonly maxRows?: number;
  /** `grid`: `off` shows every tile 1×2 (uniform), default `on`. */
  readonly spans?: "on" | "off";
  /** `grid`: per-child overrides, by card id (`tiles.storage: "parent"`, decision 214). */
  readonly childSpans?: Readonly<Record<string, TileSpanLayer>>;
  /** `grid`: per-child shapes, by card id (`tiles.storage: "parent"`, decision 257). */
  readonly childShapes?: Readonly<Record<string, TileShape>>;
  /** `tabs` (decision 245): active child card id. */
  readonly active?: CardId;
  /** `tabs` (decision 261): what closing a stage tab does to the child; default `trash`. */
  readonly close?: TabClose;
  /** `tabs` (decision 263): `false` hides the strip's new card button; default shown. */
  readonly newTab?: boolean;
  /** `canvas` (decision 254): each child's cell and stacking order, by card id. */
  readonly positions?: Readonly<Record<string, CanvasPosition>>;
}

/** What closing a `tabs` tab on the stage does (decision 261): bin the child or delete it. */
export type TabClose = "trash" | "delete";

/** What `ctx.mountLayout` renders (spec 03-views §3): the cards, the layout and its options. */
export interface LayoutSpec {
  /** The card's own children, or the cards a query matches in its read scope. */
  readonly source: "children" | CardQuery;
  readonly layout: LayoutName;
  readonly options?: CardLayoutOptions;
}

/** Whether `value` is a layout field (`{ fact }`, `{ meta }` or `{ field }`). */
export function isLayoutField(value: unknown): value is LayoutField {
  if (!isPlainObject(value) || Object.keys(value).length !== 1) return false;
  const { fact, meta, field } = value;
  if (typeof fact === "string") return fact.length > 0;
  if (typeof field === "string") return field.length > 0;
  return META_FIELDS.some((m) => m === meta);
}

/**
 * Why `spec` is not a layout spec (spec 03-views §3), or undefined: an unknown layout, a source
 * that is neither `"children"` nor a valid query, or options of the wrong shape (the grid's tile
 * options: `gridOptionsProblem`).
 */
export function layoutSpecProblem(spec: unknown): string | undefined {
  if (!isPlainObject(spec)) return "the layout spec is not an object";
  const { source, layout, options = {} } = spec;
  if (!LAYOUT_NAMES.some((name) => name === layout)) return `unknown layout ${String(layout)}`;
  if (source !== "children") {
    const problem = queryProblem(source);
    if (problem !== true) return problem.reason;
  }
  if (!isPlainObject(options)) return "options is not an object";
  const fields = ["by", "date", "start", "end"].filter(
    (key) => options[key] !== undefined && !isLayoutField(options[key]),
  );
  if (fields.length > 0) return `options.${fields.join(", options.")} must be a field`;
  const columns = options["columns"];
  const columnOk = (c: unknown) =>
    isPlainObject(c) &&
    isLayoutField(c["ref"]) &&
    (c["label"] === undefined || typeof c["label"] === "string") &&
    (c["edit"] === undefined || typeof c["edit"] === "string");
  if (columns !== undefined && !(Array.isArray(columns) && columns.every(columnOk))) {
    return "options.columns must be a list of { ref, label?, edit? }";
  }
  if (options["lanes"] !== undefined && !Array.isArray(options["lanes"])) {
    return "options.lanes must be a list";
  }
  if (options["active"] !== undefined && typeof options["active"] !== "string") {
    return "options.active must be a string";
  }
  if (
    options["close"] !== undefined &&
    options["close"] !== "trash" &&
    options["close"] !== "delete"
  ) {
    return 'options.close must be "trash" or "delete"';
  }
  if (options["newTab"] !== undefined && typeof options["newTab"] !== "boolean") {
    return "options.newTab must be a boolean";
  }
  if (options["dropAction"] !== undefined && typeof options["dropAction"] !== "string") {
    return "options.dropAction must be a string";
  }
  const grid = gridOptionsProblem(options) ?? canvasOptionsProblem(options);
  if (grid) return grid;
  const sorting = queryProblem({
    ...(options["sort"] === undefined ? {} : { sort: options["sort"] }),
    ...(options["group"] === undefined ? {} : { group: options["group"] }),
  });
  return sorting === true ? undefined : sorting.reason;
}

/**
 * `setData`'s updater form. A function type taken from a method, so it is compared bivariantly:
 * with a plain `(prev: D) => D` a `FullContext<D>` would not be assignable to
 * `FullContext<unknown>`, and the registry could not store a typed view.
 */
export type DataUpdater<D> = { bivariant(prev: D): D }["bivariant"];

export type CardContext = IconContext | ThumbnailContext | FullContext;

/** The context type of each size. */
export interface ContextBySize {
  readonly icon: IconContext;
  readonly thumbnail: ThumbnailContext;
  readonly full: FullContext;
}
