/**
 * The declarative UI card's model (spec 08-assistant §4, flag `assistant.a2ui`,
 * decision 179): a declarative surface as data, `version` `"0.8"`. Components form a flat
 * adjacency list (`{ id, component: { <Name>: props } }`) from a fixed first-party catalogue;
 * values are literals or JSON-pointer-style paths into the surface's own `dataModel`. Nothing in
 * it is code: the shell renders the catalogue. Validation, value resolution and data-model writes;
 * pure, no framework.
 */
import { isJsonValue, isPlainObject, type JsonObject, type JsonValue } from "./jsonSchema";

/** The one A2UI version the type renders. */
export const A2UI_VERSION = "0.8";

/** The card type's name. */
export const A2UI_TYPE = "a2ui";

/** The fixed catalogue: a subset of A2UI 0.8's standard components. */
export const A2UI_CATALOGUE = [
  "Text",
  "Row",
  "Column",
  "List",
  "Card",
  "Divider",
  "Button",
  "CheckBox",
  "TextField",
] as const;

export type A2uiComponentName = (typeof A2UI_CATALOGUE)[number];

/** Components per surface. */
export const MAX_A2UI_COMPONENTS = 200;
/** The serialised surface. */
export const MAX_A2UI_BYTES = 64 * 1024;
/** Segments of a data-model path. */
const MAX_PATH_DEPTH = 8;

/** A literal or a path into `dataModel` (A2UI's bound value). */
export type A2uiValue =
  | { readonly literalString: string }
  | { readonly literalNumber: number }
  | { readonly literalBoolean: boolean }
  | { readonly path: string };

/** A path-only bound value: what an input writes to. */
export interface A2uiPath {
  readonly path: string;
}

/** Child ids, in order. */
export interface A2uiChildren {
  readonly explicitList: readonly string[];
}

/** A button press, recorded as the surface's `lastAction`. */
export interface A2uiAction {
  readonly name: string;
  /** Key and value pairs resolved at the press. */
  readonly context?: readonly { readonly key: string; readonly value: A2uiValue }[];
}

export type A2uiComponent =
  | {
      readonly Text: {
        readonly text: A2uiValue;
        readonly usageHint?: "h1" | "h2" | "h3" | "h4" | "h5" | "caption" | "body";
      };
    }
  | { readonly Row: { readonly children: A2uiChildren } }
  | { readonly Column: { readonly children: A2uiChildren } }
  | { readonly List: { readonly children: A2uiChildren } }
  | { readonly Card: { readonly child: string } }
  | { readonly Divider: Readonly<Record<string, never>> }
  | { readonly Button: { readonly label: A2uiValue; readonly action: A2uiAction } }
  | { readonly CheckBox: { readonly label: A2uiValue; readonly value: A2uiPath } }
  | { readonly TextField: { readonly label: A2uiValue; readonly text: A2uiPath } };

export interface A2uiEntry {
  readonly id: string;
  readonly component: A2uiComponent;
}

/** The last button press: its action name, the button's id and the resolved context. */
export interface A2uiUserAction {
  readonly name: string;
  readonly componentId: string;
  readonly context: JsonObject;
}

/** The card's data. */
export interface A2uiData {
  readonly version: typeof A2UI_VERSION;
  /** The component rendered first; absent: an empty surface. */
  readonly root?: string;
  readonly components: readonly A2uiEntry[];
  readonly dataModel: JsonObject;
  readonly lastAction?: A2uiUserAction;
}

export const emptyA2ui = (): A2uiData => ({ version: A2UI_VERSION, components: [], dataModel: {} });

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const USAGE_HINTS = ["h1", "h2", "h3", "h4", "h5", "caption", "body"];
const MAX_TEXT = 2000;

/** The segments of `path` (`/a/b`), or undefined when it is not a path. */
export function pathSegments(path: string): string[] | undefined {
  if (!path.startsWith("/")) return undefined;
  const segments = path.slice(1).split("/");
  const ok =
    segments.length <= MAX_PATH_DEPTH && segments.every((s) => /^[A-Za-z0-9_-]{1,64}$/.test(s));
  return ok ? segments : undefined;
}

function keysOnly(value: Readonly<Record<string, unknown>>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function valueProblem(value: unknown, at: string): string | null {
  if (!isPlainObject(value) || Object.keys(value).length !== 1) {
    return `${at} must be one of literalString, literalNumber, literalBoolean, path`;
  }
  const [[key, inner]] = Object.entries(value) as [[string, unknown]];
  switch (key) {
    case "literalString":
      return typeof inner === "string" && inner.length <= MAX_TEXT
        ? null
        : `${at}.literalString must be text of up to ${MAX_TEXT} characters`;
    case "literalNumber":
      return typeof inner === "number" && Number.isFinite(inner) ? null : `${at} must be a number`;
    case "literalBoolean":
      return typeof inner === "boolean" ? null : `${at} must be a boolean`;
    case "path":
      return pathProblem(inner, at);
    default:
      return `${at} has an unknown key ${key}`;
  }
}

function pathProblem(value: unknown, at: string): string | null {
  return typeof value === "string" && pathSegments(value)
    ? null
    : `${at} must be a path such as /form/name`;
}

function childrenProblem(value: unknown, at: string): string | null {
  const list = isPlainObject(value) ? value["explicitList"] : undefined;
  return Array.isArray(list) && list.every((id) => typeof id === "string")
    ? null
    : `${at} must be { explicitList: [ids] }`;
}

/** Why a component's props are invalid for its catalogue entry, or null. */
function propsProblem(name: string, props: Readonly<Record<string, unknown>>, at: string) {
  const only = (allowed: string[]) =>
    keysOnly(props, allowed) ? null : `${at} takes only ${allowed.join(", ") || "no properties"}`;
  switch (name) {
    case "Text": {
      const hint = props["usageHint"];
      if (hint !== undefined && !USAGE_HINTS.includes(hint as string)) {
        return `${at}.usageHint must be one of ${USAGE_HINTS.join(", ")}`;
      }
      return only(["text", "usageHint"]) ?? valueProblem(props["text"], `${at}.text`);
    }
    case "Row":
    case "Column":
    case "List":
      return only(["children"]) ?? childrenProblem(props["children"], `${at}.children`);
    case "Card":
      return (
        only(["child"]) ?? (typeof props["child"] === "string" ? null : `${at}.child must be an id`)
      );
    case "Divider":
      return only([]);
    case "Button":
      return (
        only(["label", "action"]) ??
        valueProblem(props["label"], `${at}.label`) ??
        actionProblem(props["action"], `${at}.action`)
      );
    case "CheckBox":
      return (
        only(["label", "value"]) ??
        valueProblem(props["label"], `${at}.label`) ??
        pathOnlyProblem(props["value"], `${at}.value`)
      );
    case "TextField":
      return (
        only(["label", "text"]) ??
        valueProblem(props["label"], `${at}.label`) ??
        pathOnlyProblem(props["text"], `${at}.text`)
      );
    default:
      return `${at}: ${name} is not in the catalogue (${A2UI_CATALOGUE.join(", ")})`;
  }
}

function pathOnlyProblem(value: unknown, at: string): string | null {
  return isPlainObject(value) && keysOnly(value, ["path"])
    ? pathProblem(value["path"], `${at}.path`)
    : `${at} must be { path }`;
}

function actionProblem(value: unknown, at: string): string | null {
  if (!isPlainObject(value) || !keysOnly(value, ["name", "context"])) {
    return `${at} must be { name, context? }`;
  }
  const { name, context } = value;
  if (typeof name !== "string" || !ID.test(name)) return `${at}.name must be a short identifier`;
  if (context === undefined) return null;
  if (!Array.isArray(context) || context.length > 20) return `${at}.context must be a list`;
  for (const [i, pair] of context.entries()) {
    const there = `${at}.context[${i}]`;
    if (!isPlainObject(pair) || typeof pair["key"] !== "string" || !ID.test(pair["key"])) {
      return `${there} must be { key, value }`;
    }
    const problem = valueProblem(pair["value"], `${there}.value`);
    if (problem) return problem;
  }
  return null;
}

/** The ids a component refers to, in order. */
export function childIds(component: A2uiComponent): readonly string[] {
  const [props] = Object.values(component) as [Readonly<Record<string, unknown>>];
  const child = props["child"];
  if (typeof child === "string") return [child];
  const children = props["children"];
  return isPlainObject(children) && Array.isArray(children["explicitList"])
    ? (children["explicitList"] as string[])
    : [];
}

/** The catalogue name of `component`. */
export function componentName(component: A2uiComponent): A2uiComponentName {
  return Object.keys(component)[0] as A2uiComponentName;
}

/**
 * Why `components` and `root` do not form a surface, or null: unique ids, catalogue components
 * with valid props, every referenced id present, the root present, no component reachable from
 * itself, and at most `MAX_A2UI_COMPONENTS` drawn from the root, each use of a shared one counted.
 */
export function surfaceProblem(components: unknown, root: unknown): string | null {
  if (!Array.isArray(components)) return "components must be a list";
  if (components.length > MAX_A2UI_COMPONENTS) {
    return `at most ${MAX_A2UI_COMPONENTS} components`;
  }
  const byId = new Map<string, A2uiComponent>();
  for (const [i, entry] of components.entries()) {
    const at = `components[${i}]`;
    if (!isPlainObject(entry) || !keysOnly(entry, ["id", "component"])) {
      return `${at} must be { id, component }`;
    }
    const { id, component } = entry;
    if (typeof id !== "string" || !ID.test(id)) return `${at}.id must be a short identifier`;
    if (byId.has(id)) return `${at}.id ${id} is used twice`;
    if (!isPlainObject(component) || Object.keys(component).length !== 1) {
      return `${at}.component must hold exactly one catalogue component`;
    }
    const [[name, props]] = Object.entries(component) as [[string, unknown]];
    if (!isPlainObject(props)) return `${at}.component.${name} must be an object`;
    const problem = propsProblem(name, props, `${at}.component.${name}`);
    if (problem) return problem;
    byId.set(id, component as A2uiComponent);
  }
  for (const [id, component] of byId) {
    const missing = childIds(component).find((child) => !byId.has(child));
    if (missing !== undefined) return `${id} refers to ${missing}, which is not a component`;
  }
  if (root !== undefined && (typeof root !== "string" || !byId.has(root))) {
    return "root must be the id of a component";
  }
  const done = new Set<string>();
  const visiting = new Set<string>();
  const cyclic = (id: string): boolean => {
    if (done.has(id)) return false;
    if (visiting.has(id)) return true;
    visiting.add(id);
    const component = byId.get(id);
    const found = component ? childIds(component).some(cyclic) : false;
    visiting.delete(id);
    done.add(id);
    return found;
  };
  const loop = [...byId.keys()].find(cyclic);
  if (loop !== undefined) return `${loop} contains itself`;
  if (root === undefined || drawnCount(byId, root) <= MAX_A2UI_COMPONENTS) return null;
  return `at most ${MAX_A2UI_COMPONENTS} components drawn, each use counted`;
}

/**
 * How many components drawing `root` takes, one per use (a component may have several parents):
 * each counted once and its total kept, so doubling chains cost no more than their length.
 */
function drawnCount(byId: ReadonlyMap<string, A2uiComponent>, root: string): number {
  const totals = new Map<string, number>();
  const count = (id: string): number => {
    let total = totals.get(id);
    if (total === undefined) {
      const component = byId.get(id);
      const children = component ? childIds(component) : [];
      total = children.reduce((sum, child) => sum + count(child), 1);
      totals.set(id, total);
    }
    return total;
  };
  return count(root);
}

/** Why `data` is not a valid surface, or null. */
export function a2uiProblem(data: unknown): string | null {
  if (!isPlainObject(data)) return "data must be an object";
  if (!keysOnly(data, ["version", "root", "components", "dataModel", "lastAction"])) {
    return "data takes only version, root, components, dataModel, lastAction";
  }
  if (data["version"] !== A2UI_VERSION) return `version must be "${A2UI_VERSION}"`;
  if (!isPlainObject(data["dataModel"]) || !isJsonValue(data["dataModel"])) {
    return "dataModel must be a JSON object";
  }
  const action = data["lastAction"];
  if (
    action !== undefined &&
    !(
      isPlainObject(action) &&
      typeof action["name"] === "string" &&
      typeof action["componentId"] === "string" &&
      isPlainObject(action["context"]) &&
      isJsonValue(action)
    )
  ) {
    return "lastAction must be { name, componentId, context }";
  }
  const problem = surfaceProblem(data["components"], data["root"]);
  if (problem) return problem;
  return JSON.stringify(data).length <= MAX_A2UI_BYTES ? null : "the surface is over 64KB";
}

export function isA2uiData(data: unknown): data is A2uiData {
  return a2uiProblem(data) === null;
}

/** The value at `path` in `model`, or undefined. */
export function readPath(model: JsonObject, path: string): JsonValue | undefined {
  const segments = pathSegments(path);
  if (!segments) return undefined;
  let at: JsonValue | undefined = model;
  for (const segment of segments) {
    at = isPlainObject(at) ? at[segment] : undefined;
  }
  return at;
}

/** `model` with `value` at `path`, objects created on the way; undefined for an invalid path. */
export function writePath(
  model: JsonObject,
  path: string,
  value: JsonValue,
): JsonObject | undefined {
  const segments = pathSegments(path);
  if (!segments) return undefined;
  const write = (at: JsonObject, rest: readonly string[]): JsonObject => {
    const [head, ...tail] = rest as [string, ...string[]];
    if (tail.length === 0) return { ...at, [head]: value };
    const inner = at[head];
    return { ...at, [head]: write(isPlainObject(inner) ? inner : {}, tail) };
  };
  return write(model, segments);
}

/**
 * A bound value as JSON: the literal, or what `dataModel` holds at its path (null when nothing).
 */
export function resolveValue(value: A2uiValue, model: JsonObject): JsonValue {
  if ("literalString" in value) return value.literalString;
  if ("literalNumber" in value) return value.literalNumber;
  if ("literalBoolean" in value) return value.literalBoolean;
  return readPath(model, value.path) ?? null;
}

/** A bound value as display text. */
export function resolveText(value: A2uiValue, model: JsonObject): string {
  const resolved = resolveValue(value, model);
  if (resolved === null) return "";
  return typeof resolved === "string" ? resolved : JSON.stringify(resolved);
}

/** The surface's first text in reading order from the root, for its summary. */
export function firstText(data: A2uiData): string | undefined {
  const byId = new Map(data.components.map((entry) => [entry.id, entry.component]));
  const visit = (id: string): string | undefined => {
    const component = byId.get(id);
    if (!component) return undefined;
    if ("Text" in component) return resolveText(component.Text.text, data.dataModel) || undefined;
    for (const child of childIds(component)) {
      const found = visit(child);
      if (found) return found;
    }
    return undefined;
  };
  return data.root === undefined ? undefined : visit(data.root);
}
