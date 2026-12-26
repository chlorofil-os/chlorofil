/**
 * Command registry (spec 07-commands): an in-process MCP-shaped tool server with no transport.
 * Every caller — toolbar, keys, tree, menus, the console, the assistant and iframe apps — calls
 * tools here; tools validate, check scope and confirmation, then dispatch spec 01-model §3 actions.
 * The reducer stays the only state transition. No framework, no DOM (spec 09-architecture §1).
 */
import { readOnlyProblem, writeProblem } from "./access";
import type { AuditApproval, AuditLog } from "./audit";
import { snapshotsOf, touchedBy } from "./audit";
import {
  approvalKey,
  cardArgs,
  callerKind,
  inScope,
  needsConfirmation,
  policyAllows,
  policyKeys,
  scopeOf,
  visibleTo,
} from "./callerPolicy";
import type {
  CallOptions,
  Caller,
  CommandRegistry,
  ConfirmAnswer,
  ConfirmHandler,
  ConfirmRequest,
  PendingCall,
  RegistryOptions,
  ToolCall,
  ToolDef,
  ToolDescriptor,
  ToolEnv,
  ToolFile,
  ToolResult,
} from "./commandTypes";
import {
  checkSchema,
  conforms,
  type JsonObject,
  type JsonValue,
  type ObjectSchema,
  type SchemaError,
  validate,
} from "./jsonSchema";
import { DEFAULT_FLAGS } from "./flags";
import { tileConfigOf } from "./tiles";
import { LOCAL_PRINCIPAL, newId, type WorkspaceId, type WorkspaceState } from "./model";
import { outsideScope, type Refusal, refuse } from "./refusal";
import { listResources, readResource, type ResourceContents } from "./resources";
import { selectDisplayNumber, selectNode } from "./selectors";
import { createStore } from "./store";
import { toolPermissionRows } from "./toolPermissions";
import {
  errorResult,
  fileResult,
  isToolFile,
  ReentrantCallError,
  refusalResult,
  textResult,
  ToolError,
  ToolNotFoundError,
} from "./toolResults";
import { reducer, type WorkspaceAction, type WorkspaceStore } from "./workspace";

/* -------------------------------------------------------------------------- */
/* Rules (spec 07-commands §3)                                                         */
/* -------------------------------------------------------------------------- */

const NAME_PATTERN = /^[A-Za-z0-9_.-]{1,60}$/;
const MAX_DESCRIPTION = 500;

/* -------------------------------------------------------------------------- */
/* Registry                                                                   */
/* -------------------------------------------------------------------------- */

interface Bound {
  readonly args: JsonValue;
  readonly canCall: () => true | Refusal;
  readonly run: () => JsonValue | ToolFile | Promise<JsonValue | ToolFile>;
  /** The tool's `confirmWhen` for these arguments. */
  readonly confirms: boolean;
}

interface Entry {
  readonly name: string;
  readonly descriptor: ToolDescriptor;
  /** The tool has `confirmWhen` (the permission matrix, spec 07-commands §4.3). */
  readonly confirmWhen: boolean;
  /** Validates `args`; on failure pushes the errors and returns undefined. */
  readonly bind: (args: unknown, env: ToolEnv, errors: SchemaError[]) => Bound | undefined;
}

interface Change {
  readonly action: WorkspaceAction;
  readonly before: WorkspaceState;
  readonly after: WorkspaceState;
}

/**
 * One call in progress: its id, caller, start state and the accepted dispatches; the store and
 * audit log it is bound to (with `RegistryOptions.workspaces`, the workspace active when it began,
 * `workspaceId`).
 */
interface Call {
  readonly id: string;
  readonly caller: Caller;
  readonly start: WorkspaceState;
  readonly changes: Change[];
  readonly env: ToolEnv;
  readonly store: WorkspaceStore;
  readonly audit: AuditLog | undefined;
  readonly workspaceId?: WorkspaceId;
}

type Checked =
  | { readonly ok: false; readonly refusal: Refusal; readonly structured?: JsonObject }
  | { readonly ok: true; readonly bound: Bound };

/**
 * The workspace a confirmed call was bound to was unloaded or deleted while the dialog was open.
 */
const WORKSPACE_GONE = refuse("notFound", "The workspace of this call is no longer open");
/**
 * A call whose signal aborted before the handler ran, or while its confirmation was open (spec
 * 07-commands §2, decisions 264, 307).
 */
const CANCELLED = refuse("declined", "cancelled by the caller");

/**
 * The handler's answer, or false as soon as `signal` aborts (decision 307); a rejection is false.
 */
function untilAborted(
  handler: ConfirmHandler,
  request: ConfirmRequest,
  signal: AbortSignal | undefined,
): Promise<ConfirmAnswer> {
  const asked = handler(request, signal ? { signal } : undefined).catch(() => false as const);
  if (!signal) return asked;
  return new Promise<ConfirmAnswer>((resolve) => {
    const onAbort = () => resolve(false);
    signal.addEventListener("abort", onAbort, { once: true });
    void asked.then((answer) => {
      signal.removeEventListener("abort", onAbort);
      resolve(answer);
    });
  });
}

const noDispatch = (): never => {
  throw new Error("canCall must not dispatch");
};

export function createCommandRegistry(
  store: WorkspaceStore,
  {
    audit,
    dev = false,
    assistantScope = (state) => state.ui.focusId,
    newId: freshId = newId,
    now = () => new Date(),
    principal = () => LOCAL_PRINCIPAL,
    flags: flagOptions,
    tiles: tileOptions,
    tileBreakpoint,
    autoAllow,
    workspaces: binding,
  }: RegistryOptions = {},
): CommandRegistry {
  const flags = Object.freeze({ ...DEFAULT_FLAGS, ...flagOptions });
  const tiles = tileConfigOf(tileOptions);
  const tools = new Map<string, Entry>();
  const listCache = new Map<Caller, readonly ToolDescriptor[]>();
  const sessionAllowed = new Set<string>();
  let confirmHandler: ConfirmHandler | null = null;
  /**
   * Store reuse (core/store.ts): a revision counter for `listChanged`, and the last finished
   * call for `onToolCalled` (a new object per call, so every call notifies).
   */
  const revision = createStore((n: number) => n + 1, 0);
  const sessionRevision = createStore((n: number) => n + 1, 0);
  const calls = createStore((_last: ToolCall | null, call: ToolCall) => call, null);
  const pendingListeners = new Set<(call: PendingCall) => void>();

  const setSessionAllowed = (key: string, allowed: boolean): void => {
    const had = sessionAllowed.has(key);
    if (allowed === had) return;
    if (allowed) sessionAllowed.add(key);
    else sessionAllowed.delete(key);
    sessionRevision.dispatch(1);
  };

  const envFor = (
    caller: Caller,
    state: WorkspaceState,
    callId: string,
    dispatch: ToolEnv["dispatch"],
    current: () => WorkspaceState = store.getState,
    signal?: AbortSignal,
  ): ToolEnv => {
    const scope = scopeOf(caller, state, assistantScope);
    const stamp = () => ({ at: now().toISOString(), by: principal() || LOCAL_PRINCIPAL });
    const base = {
      caller,
      state,
      callId,
      dispatch,
      current,
      newId: freshId,
      now,
      stamp,
      flags,
      tiles,
      ...(signal ? { signal } : {}),
      tileBreakpoint,
    };
    return scope === undefined
      ? { ...base, inScope: () => true }
      : { ...base, scope, inScope: (id) => inScope(state, id, caller, scope) };
  };

  /**
   * A call's dispatch records each accepted change. With roles (L4, spec 06-persistence-sync §9.3)
   * it first runs the reducer on the side: a change to a card the caller may only view throws the
   * `readOnly` refusal instead, whichever tool dispatched it.
   */
  const callOn = (
    caller: Caller,
    target: WorkspaceStore,
    log: AuditLog | undefined,
    workspaceId?: WorkspaceId,
    signal?: AbortSignal,
  ): Call => {
    const start = target.getState();
    const changes: Change[] = [];
    const id = freshId();
    const dispatch: ToolEnv["dispatch"] = (action) => {
      const before = target.getState();
      if (before.sync?.access) {
        const next = reducer(before, action);
        const locked = writeProblem(before, next, touchedBy(action, before.tree, next.tree));
        if (locked !== true) throw new ToolError(locked);
      }
      target.dispatch(action);
      const after = target.getState();
      if (after !== before) changes.push({ action, before, after });
      return after;
    };
    const env = envFor(caller, start, id, dispatch, target.getState, signal);
    return {
      id,
      caller,
      start,
      changes,
      env,
      store: target,
      audit: log,
      ...(workspaceId === undefined ? {} : { workspaceId }),
    };
  };

  /** A call bound to `workspaceId` (`RegistryOptions.workspaces`); undefined when not loaded. */
  const callIn = (
    caller: Caller,
    workspaceId: WorkspaceId,
    signal?: AbortSignal,
  ): Call | undefined => {
    const target = binding?.storeOf(workspaceId);
    return target && callOn(caller, target, binding?.auditOf(workspaceId), workspaceId, signal);
  };

  /** A new call on the active workspace (the registry's store without `workspaces`). */
  const newCall = (caller: Caller, signal?: AbortSignal): Call =>
    (binding && callIn(caller, binding.active(), signal)) ??
    callOn(caller, store, audit, undefined, signal);

  /**
   * Steps up to and including `canCall` (spec 07-commands §2): exposure, schema, scope, the
   * caller's roles (a change to a card it may only view, spec 06-persistence-sync §9.3),
   * precondition.
   */
  const check = (entry: Entry, args: unknown, env: ToolEnv): Checked => {
    const { caller } = env;
    if (!visibleTo(entry.descriptor, caller)) {
      const reason = `${entry.name} is not available to ${caller}`;
      return { ok: false, refusal: refuse("notExposed", reason, { tool: entry.name, caller }) };
    }
    const errors: SchemaError[] = [];
    const bound = entry.bind(args, env, errors);
    if (!bound) {
      const list = errors.map((e) => `${e.pointer || "(arguments)"} ${e.message}`).join("; ");
      return {
        ok: false,
        refusal: refuse("invalidArguments", `Invalid arguments: ${list}`, { details: list }),
        structured: { errors: errors.map((e) => ({ pointer: e.pointer, message: e.message })) },
      };
    }
    if (env.scope !== undefined) {
      const outside = cardArgs(args).find(
        (id) => selectNode(env.state.tree, id) && !env.inScope(id),
      );
      if (outside !== undefined) return { ok: false, refusal: outsideScope(outside) };
    }
    const { annotations, _meta } = entry.descriptor;
    const locked = annotations.readOnlyHint
      ? true
      : readOnlyProblem(env.state, _meta?.["chlorofil/action"], args);
    if (locked !== true) return { ok: false, refusal: locked };
    const allowed = bound.canCall();
    return allowed === true ? { ok: true, bound } : { ok: false, refusal: allowed };
  };

  const refusal = (checked: Extract<Checked, { ok: false }>): ToolResult =>
    refusalResult(checked.refusal, checked.structured);

  /** Resolves the tool for a call; throws `ToolNotFoundError` or `ReentrantCallError`. */
  const resolve = (name: string): Entry => {
    const entry = tools.get(name);
    if (!entry) throw new ToolNotFoundError(name);
    if (store.isDispatching() && !entry.descriptor.annotations.readOnlyHint) {
      throw new ReentrantCallError(name);
    }
    return entry;
  };

  /** Audit entry (spec 07-commands §7) and `onToolCalled`; returns the result unchanged. */
  const finish = (
    entry: Entry,
    call: Call,
    result: ToolResult,
    args?: JsonValue,
    approval?: AuditApproval,
  ): ToolResult => {
    let auditId: string | undefined;
    const { name, annotations, _meta } = entry.descriptor;
    const logged = !annotations.readOnlyHint && !_meta?.["chlorofil/unaudited"];
    if (call.audit && args !== undefined && logged && call.changes.length > 0) {
      const touched = new Set(
        call.changes.flatMap((c) => touchedBy(c.action, c.before.tree, c.after.tree)),
      );
      if (touched.size > 0) {
        auditId = call.audit.record({
          id: call.id,
          at: now().toISOString(),
          caller: call.caller,
          tool: name,
          args,
          before: snapshotsOf((call.changes[0]?.before ?? call.start).tree, touched),
          after: snapshotsOf(call.store.getState().tree, touched),
          ...(approval === undefined ? {} : { approval }),
        });
      }
    }
    calls.dispatch({
      detail: {
        caller: call.caller,
        tool: name,
        isError: result.isError === true,
        ...(auditId === undefined ? {} : { auditId }),
      },
      result,
      ...(args === undefined ? {} : { args }),
    });
    return result;
  };

  const succeed = (entry: Entry, value: JsonValue | ToolFile): ToolResult => {
    const { outputSchema, name } = entry.descriptor;
    if (value === null) return textResult("Done", false);
    if (isToolFile(value)) return fileResult(value.file);
    if (dev && outputSchema) {
      const errors = validate(outputSchema, value);
      if (errors.length > 0)
        console.error(`${name}: structuredContent fails its outputSchema`, errors);
    }
    return textResult(JSON.stringify(value), false, value);
  };

  /**
   * Audit "before" is the state before the call's first change (decision 304), and a confirmed call
   * starts after its dialog, so `check` runs again after a confirmation. An async handler that
   * settles after its call aborted, having changed nothing, is `declined` (decision 304).
   */
  const execute = (
    entry: Entry,
    call: Call,
    bound: Bound,
    approval?: AuditApproval,
  ): ToolResult | Promise<ToolResult> => {
    let value: JsonValue | ToolFile | Promise<JsonValue | ToolFile>;
    try {
      value = bound.run();
    } catch (error) {
      return finish(entry, call, errorResult(error), bound.args, approval);
    }
    if (value instanceof Promise) {
      const cancelled = () => call.env.signal?.aborted === true && call.changes.length === 0;
      return value.then(
        (resolved) =>
          finish(
            entry,
            call,
            cancelled() ? refusalResult(CANCELLED) : succeed(entry, resolved),
            bound.args,
            approval,
          ),
        (error: unknown) =>
          finish(
            entry,
            call,
            cancelled() ? refusalResult(CANCELLED) : errorResult(error),
            bound.args,
            approval,
          ),
      );
    }
    return finish(entry, call, succeed(entry, value), bound.args, approval);
  };

  const confirmRequest = (
    entry: Entry,
    call: Call,
    args: JsonValue,
    remember = false,
  ): ConfirmRequest => {
    const { tree } = call.start;
    const target = cardArgs(args)
      .map((id) => selectNode(tree, id))
      .find((node) => node !== undefined);
    return {
      tool: entry.descriptor.name,
      title: entry.descriptor.title,
      caller: call.caller,
      args,
      ...(remember ? { remember: true as const } : {}),
      ...(target
        ? {
            card: {
              id: target.id,
              number: selectDisplayNumber(tree, target.id),
              title: target.title,
            },
          }
        : {}),
    };
  };

  /**
   * Rechecks after the dialog: the workspace may have changed while it was open, and the tool
   * may be gone. `onRun` marks that the call passed both and runs.
   */
  const askThenExecute = async (
    entry: Entry,
    args: JsonValue,
    first: Call,
    bound: Bound,
    onRun: () => void,
    signal?: AbortSignal,
  ): Promise<ToolResult> => {
    const key = approvalKey(first.caller, entry.name);
    const rememberable = !entry.descriptor.annotations.destructiveHint && !bound.confirms;
    const approval: AuditApproval | undefined = policyAllows(autoAllow, first.caller, entry.name)
      ? "policy"
      : rememberable && sessionAllowed.has(key)
        ? "session"
        : rememberable && (first.start.ui.toolApprovals ?? []).includes(key)
          ? "always"
          : undefined;
    if (approval === undefined) {
      const handler = confirmHandler;
      const request = confirmRequest(entry, first, bound.args, rememberable);
      const answer = handler ? await untilAborted(handler, request, signal) : false;
      if (signal?.aborted) return finish(entry, first, refusalResult(CANCELLED));
      if (!answer) {
        const text = handler ? "declined by user" : "declined: no confirmation dialog available";
        return finish(entry, first, refusalResult(refuse("declined", text)));
      }
      if (tools.get(entry.name) !== entry) throw new ToolNotFoundError(entry.name);
      if (rememberable && answer === "session") {
        setSessionAllowed(key, true);
      } else if (rememberable && answer === "always") {
        if (tools.has("ui.toolApprovals.set")) {
          await callTool("ui.toolApprovals.set", { key, scope: "always", allowed: true }, "ui");
        } else {
          setSessionAllowed(key, true);
        }
      }
    } else {
      if (signal?.aborted) return finish(entry, first, refusalResult(CANCELLED));
      if (tools.get(entry.name) !== entry) throw new ToolNotFoundError(entry.name);
    }
    const call =
      first.workspaceId === undefined
        ? newCall(first.caller, signal)
        : callIn(first.caller, first.workspaceId, signal);
    if (!call) return finish(entry, first, refusalResult(WORKSPACE_GONE));
    const again = check(entry, args, call.env);
    if (!again.ok) return finish(entry, call, refusal(again));
    onRun();
    return execute(entry, call, again.bound, approval);
  };

  /** `askThenExecute`, announced to `onToolPending` listeners before the dialog opens. */
  const confirmThenExecute = async (
    entry: Entry,
    args: JsonValue,
    first: Call,
    bound: Bound,
    signal?: AbortSignal,
  ): Promise<ToolResult> => {
    let ran = false;
    let settle: (outcome: Awaited<PendingCall["outcome"]>) => void = () => undefined;
    const outcome = new Promise<Awaited<PendingCall["outcome"]>>((resolve) => {
      settle = resolve;
    });
    const pending = { caller: first.caller, tool: entry.name, args: bound.args, outcome };
    for (const listener of pendingListeners) listener(pending);
    try {
      const result = await askThenExecute(
        entry,
        args,
        first,
        bound,
        () => {
          ran = true;
        },
        signal,
      );
      settle({ ran, result });
      return result;
    } catch (error) {
      settle({ ran, result: errorResult(error) });
      throw error;
    }
  };

  /** Synchronous up to the handler: a key or click dispatches inside its own event. */
  const callTool = (
    name: string,
    args: JsonValue,
    caller: Caller,
    options?: CallOptions,
  ): Promise<ToolResult> => {
    let entry: Entry;
    try {
      entry = resolve(name);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    const call = newCall(caller, options?.signal);
    if (options?.signal?.aborted) {
      return Promise.resolve(finish(entry, call, refusalResult(CANCELLED)));
    }
    const checked = check(entry, args, call.env);
    if (!checked.ok) return Promise.resolve(finish(entry, call, refusal(checked)));
    if (needsConfirmation(entry.descriptor, caller, checked.bound.confirms)) {
      return confirmThenExecute(entry, args, call, checked.bound, options?.signal);
    }
    return Promise.resolve(execute(entry, call, checked.bound));
  };

  /**
   * A misuse throws rather than returning a result: the caller picked the wrong method (spec
   * 07-commands §2).
   */
  const callToolSync = (name: string, args: JsonValue, caller: Caller): ToolResult => {
    const entry = resolve(name);
    if (!entry.descriptor.sync) throw new Error(`${name} is not synchronous; use callTool`);
    if (needsConfirmation(entry.descriptor, caller)) {
      throw new Error(`${name} needs confirmation for ${caller}; use callTool`);
    }
    const call = newCall(caller);
    const checked = check(entry, args, call.env);
    if (!checked.ok) return finish(entry, call, refusal(checked));
    if (needsConfirmation(entry.descriptor, caller, checked.bound.confirms)) {
      throw new Error(
        `${name} needs confirmation for ${caller} with these arguments; use callTool`,
      );
    }
    const result = execute(entry, call, checked.bound);
    if (result instanceof Promise) throw new Error(`${name} is marked sync but returned a promise`);
    return result;
  };

  /** Runs on every render of every toolbar button: no call id, no change list, no audit. */
  const checkCall = (name: string, args: JsonValue, caller: Caller): true | Refusal => {
    const entry = tools.get(name);
    if (!entry) return refuse("unknownTool", `Unknown tool ${name}`, { tool: name });
    const checked = check(entry, args, envFor(caller, store.getState(), "", noDispatch));
    return checked.ok ? true : checked.refusal;
  };

  const register = <const S extends ObjectSchema, R extends JsonValue = JsonValue>(
    def: ToolDef<S, R>,
  ): (() => void) => {
    const { name } = def;
    const problems = [
      ...(NAME_PATTERN.test(name) && !name.includes("__")
        ? []
        : [`name must match ${NAME_PATTERN.source} without "__"`]),
      ...(def.description.length <= MAX_DESCRIPTION ? [] : ["description is over 500 characters"]),
      ...checkSchema(def.inputSchema, "#/inputSchema"),
      ...(def.outputSchema ? checkSchema(def.outputSchema, "#/outputSchema") : []),
      ...(tools.has(name) ? ["a tool with this name is already registered"] : []),
    ];
    if (problems.length > 0)
      throw new Error(`Cannot register tool ${name}: ${problems.join("; ")}`);

    const descriptor: ToolDescriptor = {
      name,
      title: def.title,
      description: def.description,
      inputSchema: def.inputSchema,
      annotations: def.annotations,
      exposedTo: def.exposedTo,
      ...(def.outputSchema ? { outputSchema: def.outputSchema } : {}),
      ...(def.sync ? { sync: true } : {}),
      ...(def._meta ? { _meta: def._meta } : {}),
    };
    const entry: Entry = {
      name,
      descriptor,
      confirmWhen: def.confirmWhen !== undefined,
      bind: (args, env, errors) => {
        if (!conforms(def.inputSchema, args, errors)) return undefined;
        return {
          args,
          canCall: () => def.canCall?.(args, env) ?? true,
          run: () => def.handler(args, env),
          confirms: def.confirmWhen?.(args) ?? false,
        };
      },
    };
    tools.set(name, entry);
    listCache.clear();
    revision.dispatch(1);
    return () => {
      if (tools.get(name) !== entry) return;
      tools.delete(name);
      listCache.clear();
      revision.dispatch(1);
    };
  };

  const listTools = (caller: Caller): readonly ToolDescriptor[] => {
    let list = listCache.get(caller);
    if (!list) {
      list = [...tools.values()].map((e) => e.descriptor).filter((t) => visibleTo(t, caller));
      listCache.set(caller, list);
    }
    return list;
  };

  /* Resources (spec 07-commands §8) ------------------------------------------------- */

  const read = (uri: string, caller: Caller): ResourceContents => {
    const state = store.getState();
    const scope = scopeOf(caller, state, assistantScope);
    const iframe = callerKind(caller) === "iframe";
    return readResource(state, uri, {
      caller,
      iframe,
      ...(scope === undefined ? {} : { covers: (id) => inScope(state, id, caller, scope) }),
    });
  };

  return {
    flags,
    activeWorkspace: () => binding?.active(),
    listTools,
    callTool,
    callToolSync,
    checkCall,
    listResources: (caller) => listResources(callerKind(caller) === "iframe"),
    readResource: read,
    register,
    onListChanged: (listener) => revision.subscribe(() => listener()),
    setConfirmHandler: (handler) => {
      confirmHandler = handler;
    },
    confirm: (request) =>
      confirmHandler
        ? confirmHandler(request).then(
            (answer) => Boolean(answer),
            () => false,
          )
        : Promise.resolve(false),
    onToolCalled: (listener) =>
      calls.subscribe((call) => {
        if (call) listener(call);
      }),
    onToolPending: (listener) => {
      pendingListeners.add(listener);
      return () => {
        pendingListeners.delete(listener);
      };
    },
    sessionApprovals: () => [...sessionAllowed].sort(),
    setSessionApproval: setSessionAllowed,
    sessionApprovalsRevision: () => sessionRevision.getState(),
    onSessionApprovalsChanged: (listener) => sessionRevision.subscribe(() => listener()),
    policyApprovals: () => policyKeys(autoAllow),
    toolPermissions: () =>
      toolPermissionRows(tools.values(), {
        policy: autoAllow,
        session: sessionAllowed,
        always: store.getState().ui.toolApprovals ?? [],
      }),
  };
}
