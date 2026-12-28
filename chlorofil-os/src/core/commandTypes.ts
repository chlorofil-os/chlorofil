/**
 * Command registry shapes (spec 07-commands §2): callers, tool definitions and descriptors,
 * results, confirmation requests and the registry interface. Types only; `commands.ts` implements
 * them.
 */
import type { AuditLog } from "./audit";
import type { CardLabel } from "./cardInfo";
import {} from "./cardInfo";
import type { ToolCalledDetail } from "./events";
import type { Flags } from "./flags";
import type { FromSchema, JsonSchema, JsonValue, ObjectSchema } from "./jsonSchema";
import type { CardId, Stamp, WorkspaceId, WorkspaceState } from "./model";
import type { Refusal } from "./refusal";
import type { ResourceContents, ResourceDescriptor } from "./resources";
import type { TileConfig, TileOptions } from "./tiles";
import type { ToolPermissionRow } from "./toolPermissions";
import type { WorkspaceAction, WorkspaceStore } from "./workspace";

/**
 * Who calls (spec 07-commands §4): `card:<id>` is a card view's `ctx.call` (decision 111), limited
 * to the provision allow-list (`PROVISION_TOOLS`).
 */
export type Caller = "ui" | "assistant" | `iframe:${CardId}` | `card:${CardId}` | "external";
export type CallerKind = "ui" | "assistant" | "iframe" | "card" | "external";

export interface ToolAnnotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
}

export interface ToolMeta {
  /** spec 01-model §3 action it dispatches. */
  readonly "chlorofil/action"?: WorkspaceAction["type"];
  /** spec 06-persistence-sync §5 operation the resulting write maps to. */
  readonly "chlorofil/operationId"?: string;
  /** No backend equivalent. */
  readonly "chlorofil/clientOnly"?: true;
  /** Writes no audit entry (spec 07-commands §7): a card action declared `audited: false`. */
  readonly "chlorofil/unaudited"?: true;
}

export interface ToolEnv {
  readonly caller: Caller;
  /** Snapshot at call time. */
  readonly state: WorkspaceState;
  /** Dispatches and returns the new state; the same object means the reducer rejected it. */
  readonly dispatch: (action: WorkspaceAction) => WorkspaceState;
  /** Scope root (assistant: the focused card; iframe: its own card). */
  readonly scope?: CardId;
  /**
   * Whether the caller's scope (spec 07-commands §4) covers a card in `state`; always true without
   * a scope.
   */
  readonly inScope: (id: CardId) => boolean;
  /** The call's id; empty in `canCall`, which never writes an audit entry. */
  readonly callId: string;
  /** Fresh card ids for the actions a handler dispatches (`RegistryOptions.newId`). */
  readonly newId: () => string;
  /** The clock (`RegistryOptions.now`). */
  readonly now: () => Date;
  /**
   * The meta stamp of a change made now (spec 01-model §3, decision 150): the clock's time and the
   * session's principal (`RegistryOptions.principal`), for every caller (the assistant and app
   * frames act for the user).
   */
  readonly stamp: () => Stamp;
  /** The feature flags (`RegistryOptions.flags`). */
  readonly flags: Flags;
  /** The mount's tile configuration (`RegistryOptions.tiles` resolved, decision 212). */
  readonly tiles: TileConfig;
  /**
   * The call's `CallOptions.signal` (spec 07-commands §2, decision 304): an async handler stops its
   * work when it aborts.
   */
  readonly signal?: AbortSignal;
  /** The store's state now, for an async handler after an await (decision 304). */
  readonly current: () => WorkspaceState;
  /** The active breakpoint of a card's tile grid (`RegistryOptions.tileBreakpoint`, 260). */
  readonly tileBreakpoint?: ((cardId: CardId) => string | undefined) | undefined;
}

/**
 * A tool. `S` is the input schema; handlers and `canCall` receive arguments already validated
 * against it, typed by `FromSchema<S>`.
 */
export interface ToolDef<S extends ObjectSchema = ObjectSchema, R extends JsonValue = JsonValue> {
  /** spec 07-commands §3. */
  readonly name: string;
  readonly title: string;
  /** ≤ 500 chars. */
  readonly description: string;
  readonly inputSchema: S;
  readonly outputSchema?: JsonSchema;
  readonly annotations: ToolAnnotations;
  readonly exposedTo: readonly CallerKind[];
  /** The handler is synchronous; callable via callToolSync. */
  readonly sync?: true;
  /** Precondition; otherwise the refusal (drives disabled buttons). */
  readonly canCall?: (args: FromSchema<S>, env: ToolEnv) => true | Refusal;
  /**
   * Beside the caller and annotation rules (spec 07-commands §4): true when this call needs
   * confirmation from every caller but `ui` (e.g. `workspace.notify` to the whole workspace).
   */
  readonly confirmWhen?: (args: FromSchema<S>) => boolean;
  /**
   * Returns `structuredContent` (null = none), or a file (`ToolFile`, decision 167). Throws
   * `ToolError` for an execution error; the registry turns it into an error result.
   */
  readonly handler: (args: FromSchema<S>, env: ToolEnv) => R | ToolFile | Promise<R | ToolFile>;
  readonly _meta?: ToolMeta;
}

/** A tool as listed: the definition without its functions. */
export type ToolDescriptor = Omit<ToolDef, "handler" | "canCall" | "confirmWhen">;

/**
 * A file a tool returns (spec 07-commands §2, decision 167): its name, MIME type and bytes, as a
 * `Blob` or as text.
 */
export type ToolFileData = { readonly name: string; readonly mime: string } & (
  | { readonly blob: Blob; readonly text?: never }
  | { readonly text: string; readonly blob?: never }
);

/** What a handler returns for a file (decision 167). */
export interface ToolFile {
  readonly file: ToolFileData;
}

export interface ToolResult {
  /** ≥ 1 item. */
  readonly content: readonly { readonly type: "text"; readonly text: string }[];
  readonly structuredContent?: JsonValue;
  /**
   * A file the tool returned (decision 167); `structuredContent` then describes it as `{ file: {
   * name, mime, size, text? } }`. A shell downloads it for a `ui` call.
   */
  readonly file?: ToolFileData;
  readonly isError?: boolean;
}

/**
 * Answer to a confirmation dialog (spec 07-commands §2, decision 265): once, this session, or
 * always.
 */
export type ConfirmAnswer = boolean | "session" | "always";

/** Host-supplied pre-approval rules (spec 07-commands §4.1, decision 265). */
export interface AutoAllowPolicy {
  readonly allow?: readonly {
    readonly caller: CallerKind;
    readonly tools: readonly string[] | "*";
  }[];
}

/** What the confirmation dialog shows (spec 07-commands §4). */
export interface ConfirmRequest {
  readonly tool: string;
  readonly title: string;
  readonly caller: Caller;
  readonly card?: CardLabel;
  readonly args: JsonValue;
  /** True when the dialog may offer "Allow for this session" and "Always allow" (decision 265). */
  readonly remember?: true;
}

/**
 * Answers a confirmation; `options.signal` is the call's (decision 307): when it aborts, the
 * registry stops waiting and the handler closes its dialog for `request`.
 */
export type ConfirmHandler = (
  request: ConfirmRequest,
  options?: CallOptions,
) => Promise<ConfirmAnswer>;

/** One finished call, for observers (the outbound DOM event, shell announcements). */
export interface ToolCall {
  readonly detail: ToolCalledDetail;
  readonly result: ToolResult;
  /** The validated arguments of a call that ran; absent for one refused before it ran. */
  readonly args?: JsonValue;
}

/**
 * A call waiting for the confirmation dialog (spec 07-commands §4), for observers (an app card's
 * host, spec 02-card-types §5.2): its validated arguments, and how it ends: `ran` false when it was
 * declined or refused on the recheck after the dialog, with that result.
 */
export interface PendingCall {
  readonly caller: Caller;
  readonly tool: string;
  readonly args: JsonValue;
  readonly outcome: Promise<{ readonly ran: boolean; readonly result: ToolResult }>;
}

/** Per-call options for `callTool` (spec 07-commands §2, decision 264). */
export interface CallOptions {
  readonly signal?: AbortSignal;
}

export interface CommandRegistry {
  /** The feature flags in force (`RegistryOptions.flags` over `DEFAULT_FLAGS`). */
  readonly flags: Flags;
  /**
   * The workspace a call starting now binds to (`RegistryOptions.workspaces`, decision 299);
   * undefined on a registry without a binding (a headless seed or purge registry).
   */
  readonly activeWorkspace: () => WorkspaceId | undefined;
  /** Memoised. */
  readonly listTools: (caller: Caller) => readonly ToolDescriptor[];
  readonly callTool: (
    name: string,
    args: JsonValue,
    caller: Caller,
    options?: CallOptions,
  ) => Promise<ToolResult>;
  /** Throws if the tool is unknown, not `sync`, or the call needs confirmation. */
  readonly callToolSync: (name: string, args: JsonValue, caller: Caller) => ToolResult;
  /**
   * The checks `callTool` makes up to the tool's `canCall` (spec 07-commands §2), without running
   * it: true, or the refusal with its code and params. An unknown tool is the refusal
   * `unknownTool`.
   */
  readonly checkCall: (name: string, args: JsonValue, caller: Caller) => true | Refusal;
  readonly listResources: (caller: Caller) => readonly ResourceDescriptor[];
  readonly readResource: (uri: string, caller: Caller) => ResourceContents;
  /** Returns the unregister function. Throws on an invalid name, description or schema. */
  readonly register: <const S extends ObjectSchema, R extends JsonValue = JsonValue>(
    def: ToolDef<S, R>,
  ) => () => void;
  readonly onListChanged: (listener: () => void) => () => void;
  /** The shell supplies the dialog; null = none (calls that need one are declined). */
  readonly setConfirmHandler: (handler: ConfirmHandler | null) => void;
  /**
   * Asks the shell's dialog outside a tool call (an app's `ui/open-link`, spec 02-card-types §5.2);
   * false without a dialog or when it fails.
   */
  readonly confirm: (request: ConfirmRequest) => Promise<boolean>;
  readonly onToolCalled: (listener: (call: ToolCall) => void) => () => void;
  /** Each call that starts waiting for the confirmation dialog. Returns the unsubscribe. */
  readonly onToolPending: (listener: (call: PendingCall) => void) => () => void;
  /** Sorted `<CallerKind>:<tool>` keys allowed for this session (decision 265). */
  readonly sessionApprovals: () => readonly string[];
  /** Adds or removes a session-scoped pre-approval key (decision 265). */
  readonly setSessionApproval: (key: string, allowed: boolean) => void;
  /** Counts changes to session-scoped pre-approvals (decision 265). */
  readonly sessionApprovalsRevision: () => number;
  /**
   * Called whenever session-scoped pre-approvals change; returns the unsubscribe (decision 265).
   */
  readonly onSessionApprovalsChanged: (listener: () => void) => () => void;
  /**
   * Sorted `<CallerKind>:<tool>` keys or `*` rules configured by the host policy (decision 265).
   */
  readonly policyApprovals: () => readonly string[];
  /**
   * The tool permission matrix (spec 07-commands §4.3, decision 273): every tool a non-`ui` caller
   * sees, with what a call from each caller kind does under the current pre-approvals.
   */
  readonly toolPermissions: () => readonly ToolPermissionRow[];
}

export interface RegistryOptions {
  readonly audit?: AuditLog;
  /** Dev builds: validate `structuredContent` against `outputSchema` and log mismatches. */
  readonly dev?: boolean;
  /** The assistant's scope root (spec 08-assistant §3); default the focused card. */
  readonly assistantScope?: (state: WorkspaceState) => CardId;
  /** Call ids and the card ids tools create (default: a random UUID, `newId`). */
  readonly newId?: () => string;
  /** Audit times, export dates and meta stamps (default: the system clock). */
  readonly now?: () => Date;
  /**
   * The session's principal id for meta stamps (decision 150); default (and when it returns "")
   * `"local"`, a mount without identity.
   */
  readonly principal?: () => string;
  /** Feature flags set by the shell configuration (default: all off, `DEFAULT_FLAGS`). */
  readonly flags?: Partial<Flags>;
  /**
   * The mount option `tiles` (decision 212) that `workspace.card.setTile` enforces; default all
   * defaults.
   */
  readonly tiles?: TileOptions;
  /**
   * The active breakpoint of the grid card `cardId`'s tile is drawn in (decision 260), read by
   * `workspace.card.setTile` when a call names none and `tiles.breakpoints` is set; absent or
   * undefined = `base`. The shell's lookup.
   */
  readonly tileBreakpoint?: (cardId: CardId) => string | undefined;
  /** Host policy pre-approving non-`ui` tool calls without a dialog (decision 265). */
  readonly autoAllow?: AutoAllowPolicy;
  /**
   * Multi-workspace (decision 105): each call binds to the workspace active when
   * it starts, so a confirmation or async handler that resolves after a switch reads, writes and
   * audits where it began. Absent: the registry's store and `audit`.
   */
  readonly workspaces?: CallBinding;
}

/**
 * The workspaces a registry's calls bind to (decision 105). `storeOf`: the workspace's slice
 * as a store whose dispatches carry its id, undefined when it is not loaded; `auditOf`: its audit
 * log.
 */
export interface CallBinding {
  readonly active: () => WorkspaceId;
  readonly storeOf: (id: WorkspaceId) => WorkspaceStore | undefined;
  readonly auditOf: (id: WorkspaceId) => AuditLog | undefined;
}
