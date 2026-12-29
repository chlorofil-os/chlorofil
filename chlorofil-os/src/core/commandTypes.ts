/** Command registry shapes (spec 07-commands §2). Types only; `commands.ts` implements them. */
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
 * Who calls (spec 07-commands §4). `card:<id>` is a card view's `ctx.call`, limited to the
 * provision allow-list (`PROVISION_TOOLS`).
 */
export type Caller = "ui" | "assistant" | `iframe:${CardId}` | `card:${CardId}` | "external";
export type CallerKind = "ui" | "assistant" | "iframe" | "card" | "external";

export interface ToolAnnotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
}

export interface ToolMeta {
  /** The spec 01-model §3 action it dispatches. */
  readonly "chlorofil/action"?: WorkspaceAction["type"];
  /** The contract's operation the resulting write maps to. */
  readonly "chlorofil/operationId"?: string;
  /** No backend equivalent. */
  readonly "chlorofil/clientOnly"?: true;
  /** Writes no audit entry: a card action declared `audited: false`. */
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
  /** Whether the caller's scope covers a card in `state`; always true without a scope. */
  readonly inScope: (id: CardId) => boolean;
  /** The call's id; empty in `canCall`, which never writes an audit entry. */
  readonly callId: string;
  /** Fresh card ids for the actions a handler dispatches. */
  readonly newId: () => string;
  readonly now: () => Date;
  /**
   * The meta stamp of a change made now: the clock's time and the session's principal, for every
   * caller (the assistant and app frames act for the user).
   */
  readonly stamp: () => Stamp;
  readonly flags: Flags;
  /** The mount's tile configuration. */
  readonly tiles: TileConfig;
  /** The call's `CallOptions.signal`: an async handler stops its work when it aborts. */
  readonly signal?: AbortSignal;
  /** The store's state now, for an async handler after an await. */
  readonly current: () => WorkspaceState;
  /** The active breakpoint of a card's tile grid. */
  readonly tileBreakpoint?: ((cardId: CardId) => string | undefined) | undefined;
}

/**
 * A tool. Handlers and `canCall` receive arguments already validated against `S`, the input schema,
 * and typed by it.
 */
export interface ToolDef<S extends ObjectSchema = ObjectSchema, R extends JsonValue = JsonValue> {
  /** Named as spec 07-commands §3 says. */
  readonly name: string;
  readonly title: string;
  /** ≤ 500 chars. */
  readonly description: string;
  readonly inputSchema: S;
  readonly outputSchema?: JsonSchema;
  readonly annotations: ToolAnnotations;
  readonly exposedTo: readonly CallerKind[];
  /** The handler is synchronous; callable via `callToolSync`. */
  readonly sync?: true;
  /** Precondition; otherwise the refusal (drives disabled buttons). */
  readonly canCall?: (args: FromSchema<S>, env: ToolEnv) => true | Refusal;
  /**
   * Beside the caller and annotation rules (spec 07-commands §4): true when this call needs
   * confirmation from every caller but `ui` (e.g. `workspace.notify` to the whole workspace).
   */
  readonly confirmWhen?: (args: FromSchema<S>) => boolean;
  /**
   * Returns `structuredContent` (null = none), or a file. Throws `ToolError` for an execution
   * error; the registry turns it into an error result.
   */
  readonly handler: (args: FromSchema<S>, env: ToolEnv) => R | ToolFile | Promise<R | ToolFile>;
  readonly _meta?: ToolMeta;
}

/** A tool as listed: the definition without its functions. */
export type ToolDescriptor = Omit<ToolDef, "handler" | "canCall" | "confirmWhen">;

/** A file a tool returns: its name, MIME type and bytes, as a `Blob` or as text. */
export type ToolFileData = { readonly name: string; readonly mime: string } & (
  | { readonly blob: Blob; readonly text?: never }
  | { readonly text: string; readonly blob?: never }
);

export interface ToolFile {
  readonly file: ToolFileData;
}

export interface ToolResult {
  /** ≥ 1 item. */
  readonly content: readonly { readonly type: "text"; readonly text: string }[];
  readonly structuredContent?: JsonValue;
  /**
   * A file the tool returned; `structuredContent` then describes it as
   * `{ file: { name, mime, size, text? } }`. A shell downloads it for a `ui` call.
   */
  readonly file?: ToolFileData;
  readonly isError?: boolean;
}

/** Answer to a confirmation dialog: once, this session, or always. */
export type ConfirmAnswer = boolean | "session" | "always";

/** Host-supplied pre-approval rules (spec 07-commands §4.1). */
export interface AutoAllowPolicy {
  readonly allow?: readonly {
    readonly caller: CallerKind;
    readonly tools: readonly string[] | "*";
  }[];
}

export interface ConfirmRequest {
  readonly tool: string;
  readonly title: string;
  readonly caller: Caller;
  readonly card?: CardLabel;
  readonly args: JsonValue;
  /** True when the dialog may offer "Allow for this session" and "Always allow". */
  readonly remember?: true;
}

/**
 * Answers a confirmation. When `options.signal` (the call's) aborts, the registry stops waiting and
 * the handler closes its dialog for `request`.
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
 * A call waiting for the confirmation dialog, for observers (an app card's host): its validated
 * arguments, and how it ends. `ran` is false when it was declined or refused on the recheck after
 * the dialog, with that result.
 */
export interface PendingCall {
  readonly caller: Caller;
  readonly tool: string;
  readonly args: JsonValue;
  readonly outcome: Promise<{ readonly ran: boolean; readonly result: ToolResult }>;
}

/** Per-call options for `callTool`. */
export interface CallOptions {
  readonly signal?: AbortSignal;
}

export interface CommandRegistry {
  readonly flags: Flags;
  /**
   * The workspace a call starting now binds to; undefined on a registry without a binding (a
   * headless seed or purge registry).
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
   * The checks `callTool` makes up to the tool's `canCall`, without running it: true, or the
   * refusal. An unknown tool is the refusal `unknownTool`.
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
   * Asks the shell's dialog outside a tool call (an app's `ui/open-link`); false without a dialog
   * or when it fails.
   */
  readonly confirm: (request: ConfirmRequest) => Promise<boolean>;
  readonly onToolCalled: (listener: (call: ToolCall) => void) => () => void;
  /** Each call that starts waiting for the confirmation dialog. Returns the unsubscribe. */
  readonly onToolPending: (listener: (call: PendingCall) => void) => () => void;
  /** Sorted `<CallerKind>:<tool>` keys allowed for this session. */
  readonly sessionApprovals: () => readonly string[];
  readonly setSessionApproval: (key: string, allowed: boolean) => void;
  /** Counts changes to the session's pre-approvals. */
  readonly sessionApprovalsRevision: () => number;
  /** Called whenever the session's pre-approvals change; returns the unsubscribe. */
  readonly onSessionApprovalsChanged: (listener: () => void) => () => void;
  /** Sorted `<CallerKind>:<tool>` keys or `*` rules configured by the host policy. */
  readonly policyApprovals: () => readonly string[];
  /**
   * The tool permission matrix (spec 07-commands §4.3): every tool a non-`ui` caller sees, with
   * what a call from each caller kind does under the current pre-approvals.
   */
  readonly toolPermissions: () => readonly ToolPermissionRow[];
}

export interface RegistryOptions {
  readonly audit?: AuditLog;
  /** Dev builds: validate `structuredContent` against `outputSchema` and log mismatches. */
  readonly dev?: boolean;
  /** The assistant's scope root; default the focused card. */
  readonly assistantScope?: (state: WorkspaceState) => CardId;
  /** Call ids and the card ids tools create (default: a random UUID, `newId`). */
  readonly newId?: () => string;
  /** Audit times, export dates and meta stamps (default: the system clock). */
  readonly now?: () => Date;
  /** The session's principal id for meta stamps; default (and when it returns "") `"local"`. */
  readonly principal?: () => string;
  /** Default: all off (`DEFAULT_FLAGS`). */
  readonly flags?: Partial<Flags>;
  /** The mount option `tiles`, which `workspace.card.setTile` enforces. */
  readonly tiles?: TileOptions;
  /**
   * The active breakpoint of the grid card `cardId`'s tile is drawn in, read by
   * `workspace.card.setTile` when a call names none; absent or undefined = `base`.
   */
  readonly tileBreakpoint?: (cardId: CardId) => string | undefined;
  /** Host policy pre-approving non-`ui` tool calls without a dialog. */
  readonly autoAllow?: AutoAllowPolicy;
  /**
   * Multi-workspace: each call binds to the workspace active when it starts, so a confirmation or
   * async handler that resolves after a switch reads, writes and audits where it began. Absent: the
   * registry's store and `audit`.
   */
  readonly workspaces?: CallBinding;
}

/**
 * The workspaces a registry's calls bind to. `storeOf`: the workspace's slice as a store whose
 * dispatches carry its id, undefined when it is not loaded.
 */
export interface CallBinding {
  readonly active: () => WorkspaceId;
  readonly storeOf: (id: WorkspaceId) => WorkspaceStore | undefined;
  readonly auditOf: (id: WorkspaceId) => AuditLog | undefined;
}
