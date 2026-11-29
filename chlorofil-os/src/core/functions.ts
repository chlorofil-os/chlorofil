/**
 * Function references (spec 02-card-types §2.5, decision 160): a value `{ fn, args }` anywhere in
 * data, facts and filters names a function the app registered, and is evaluated where it is read;
 * stored data keeps the reference, so it stays plain JSON. Functions are pure and synchronous; a
 * type's `functions` and the workspace's policy allow or deny names (deny wins). An unregistered,
 * denied, throwing or non-conforming call evaluates to `null`, logged once. Pure, no framework.
 */
import { conforms, isPlainObject, type JsonSchema, type JsonValue } from "./jsonSchema";
import type { FnRef, WorkspaceId } from "./model";
import type { Store } from "./store";

/** What a function gets besides its arguments: the evaluation time (ISO). */
export interface FunctionEnv {
  readonly now: string;
}

/**
 * An app function (spec 02-card-types §2.5): `args` are checked against `argsSchema` before `run`.
 */
export interface FunctionDef {
  readonly name: string;
  /** ≤ 500 characters. */
  readonly description: string;
  readonly argsSchema: JsonSchema;
  run(args: JsonValue, env: FunctionEnv): JsonValue;
}

/** Names a type or a workspace allows (absent = any) and denies; deny wins. */
export interface FunctionPolicy {
  readonly allow?: readonly string[];
  readonly deny?: readonly string[];
}

/** How a value is evaluated: when, and under which type policy (the workspace's is added). */
export interface EvaluateOptions {
  readonly now: string;
  readonly policy?: FunctionPolicy;
}

const NAME_PATTERN = /^[a-z][a-zA-Z0-9_.-]{0,63}$/;

const functions = new Map<string, FunctionDef>();
const workspacePolicies = new Map<WorkspaceId, FunctionPolicy>();
let activeWorkspace: WorkspaceId | undefined;
let revision = 0;
const logged = new Set<string>();

/**
 * Whether `value` is a function reference: an object whose keys are exactly `fn` (a string) and
 * `args`.
 */
export function isFnRef(value: unknown): value is FnRef {
  if (!isPlainObject(value) || typeof value["fn"] !== "string") return false;
  const keys = Object.keys(value);
  return keys.length === 2 && keys.includes("args");
}

/**
 * Registers an app function (spec 02-card-types §2.5); throws on an invalid or duplicate name or a
 * missing `run`. Returns the function that removes it. Summaries are recomputed with it.
 */
export function registerFunction(def: FunctionDef): () => void {
  if (!NAME_PATTERN.test(def.name) || functions.has(def.name)) {
    throw new Error(`Cannot register function ${def.name}: invalid or duplicate name`);
  }
  if (typeof def.run !== "function" || !isPlainObject(def.argsSchema)) {
    throw new Error(`Cannot register function ${def.name}: invalid definition`);
  }
  functions.set(def.name, def);
  changed();
  return () => {
    if (functions.get(def.name) !== def) return;
    functions.delete(def.name);
    changed();
  };
}

export function getFunction(name: string): FunctionDef | undefined {
  return functions.get(name);
}

export function listFunctions(): readonly FunctionDef[] {
  return [...functions.values()];
}

/** Sets (or with `undefined` clears) the policy of workspace `workspaceId`. */
export function setFunctionPolicy(workspaceId: WorkspaceId, policy?: FunctionPolicy): void {
  if (policy) workspacePolicies.set(workspaceId, policy);
  else workspacePolicies.delete(workspaceId);
  if (workspaceId === activeWorkspace) changed();
}

/**
 * The workspace whose policy evaluation applies: the mounted one, or with more than one workspace
 * the one the shell shows (`followFunctionWorkspace`), set by the boot. Card summaries are
 * selectors over a tree, which names no workspace.
 */
export function setFunctionWorkspace(workspaceId: WorkspaceId | undefined): void {
  if (workspaceId === activeWorkspace) return;
  activeWorkspace = workspaceId;
  changed();
}

/**
 * Keeps the policy workspace on the one `root` shows (decision 203): set now and on every switch,
 * so summaries re-evaluate under the new workspace's policy. Subscribed before the shells, it
 * bumps the revision before they re-read. Returns the unsubscribe.
 */
export function followFunctionWorkspace(
  root: Pick<Store<{ readonly active: WorkspaceId }, never>, "getState" | "subscribe">,
): () => void {
  setFunctionWorkspace(root.getState().active);
  return root.subscribe((state) => setFunctionWorkspace(state.active));
}

/** Changes on every registration, removal and policy change; summary caches compare it. */
export function functionsRevision(): number {
  return revision;
}

function changed(): void {
  revision += 1;
  logged.clear();
}

function warnOnce(key: string, message: string, error?: unknown): void {
  if (logged.has(key)) return;
  logged.add(key);
  console.error(`ChloroFilOS: ${message}`, ...(error === undefined ? [] : [error]));
}

/** Whether `name` passes the type's and the workspace's lists. */
export function functionAllowed(name: string, policy?: FunctionPolicy): boolean {
  const workspace =
    activeWorkspace === undefined ? undefined : workspacePolicies.get(activeWorkspace);
  for (const p of [policy, workspace]) {
    if (!p) continue;
    if (p.deny?.includes(name)) return false;
    if (p.allow && !p.allow.includes(name)) return false;
  }
  return true;
}

/** One reference evaluated: its value, or `null` (logged once) when it cannot run. */
function call(ref: FnRef, options: EvaluateOptions): JsonValue {
  const def = functions.get(ref.fn);
  if (!def) {
    warnOnce(`unknown:${ref.fn}`, `function ${ref.fn} is not registered`);
    return null;
  }
  if (!functionAllowed(ref.fn, options.policy)) {
    warnOnce(`denied:${ref.fn}`, `function ${ref.fn} is not allowed here`);
    return null;
  }
  const args = evaluate(ref.args, options);
  if (!conforms(def.argsSchema, args)) {
    warnOnce(`args:${ref.fn}`, `function ${ref.fn}: the arguments do not fit its argsSchema`);
    return null;
  }
  try {
    return def.run(args, { now: options.now }) ?? null;
  } catch (error) {
    warnOnce(`threw:${ref.fn}`, `function ${ref.fn} threw`, error);
    return null;
  }
}

/**
 * `value` with every function reference in it replaced by its result (arguments first, so a
 * reference may take another's result). The same object when it holds none.
 */
export function evaluate<T>(value: T, options: EvaluateOptions): T | JsonValue {
  if (Array.isArray(value)) {
    let out: unknown[] | undefined;
    value.forEach((item: unknown, i) => {
      const next = evaluate(item, options);
      if (next !== item) (out ??= [...(value as unknown[])])[i] = next;
    });
    return (out ?? value) as T;
  }
  if (!isPlainObject(value)) return value;
  if (isFnRef(value)) return call(value, options);
  let out: Record<string, unknown> | undefined;
  for (const [key, item] of Object.entries(value)) {
    const next = evaluate(item, options);
    if (next !== item) (out ??= { ...value })[key] = next;
  }
  return (out ?? value) as T;
}

/** Whether `value` holds a function reference anywhere. */
export function holdsFnRef(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(holdsFnRef);
  if (!isPlainObject(value)) return false;
  return isFnRef(value) || Object.values(value).some(holdsFnRef);
}
