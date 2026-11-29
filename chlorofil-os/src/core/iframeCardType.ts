/**
 * Iframe card types (spec 02-card-types §5, §5.6): the pure parts every app card shares (its
 * persisted `state` and app-supplied `summary`, the `getState` / `setState` actions, source checks)
 * and `iframeCardType()`, the only way a third-party type registers. A third-party type is data —
 * an HTML page, its declared domains and tool schemas — so none of its code runs in the shell's
 * realm; its views are the shell's MCP Apps host (core/browser/appHost.ts), loaded on first mount.
 * No DOM.
 */
import {
  conforms,
  isJsonValue,
  isPlainObject,
  type JsonValue,
  type ObjectSchema,
} from "./jsonSchema";
import {
  cardAction,
  type CardActionDef,
  type CardTypeDef,
  type IconRef,
  type Summary,
} from "./registry";
import { IDEMPOTENT, READ_ONLY } from "./tools/common";

/**
 * The ChloroFilOS extension notification that relays a key out of a frame (spec 02-card-types
 * §5.5).
 */
export const KEY_NOTIFICATION = "chlorofil/notifications/key";

/** Persisted app state, serialised (spec 02-card-types §5.1). */
export const MAX_APP_STATE = 64 * 1024;
/** Inline HTML (spec 02-card-types §5.1). */
export const MAX_APP_HTML = 256 * 1024;

/**
 * What every app card persists for its app (spec 02-card-types §5.1): app-owned state and summary.
 */
export interface AppStateData {
  readonly state?: JsonValue;
  readonly summary?: Summary;
}

/**
 * Where an app's page comes from (spec 02-card-types §5.1, §5.3): exactly one of an `https:` URL or
 * inline HTML, and the exact `https://` origins it may connect to and load resources from.
 */
export interface AppSource {
  readonly src?: string;
  readonly html?: string;
  readonly connectDomains: readonly string[];
  readonly resourceDomains: readonly string[];
}

/**
 * A tool a third-party type declares as data (spec 02-card-types §5.6); the app runs it while
 * mounted.
 */
export interface AppToolDecl {
  readonly title: string;
  /** ≤ 500 characters. */
  readonly description: string;
  readonly inputSchema: ObjectSchema;
}

/** A third-party card type, as data (spec 02-card-types §5.6). */
export interface IframeCardManifest {
  readonly type: string;
  readonly label: string;
  readonly icon: IconRef;
  readonly source: AppSource;
  readonly tools?: Readonly<Record<string, AppToolDecl>>;
}

/** The most tools an app declares itself that the host takes (decision 179). */
export const MAX_APP_TOOLS = 20;

const APP_TOOL_NAME = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * The tools an app lists itself (flag `iframe.appTools`, spec 02-card-types §5.4) from its
 * `tools/list` result, as declarations: the first `MAX_APP_TOOLS` with a name of letters, digits,
 * `_` and `-` (≤ 40), a title (≤ 80, default the name), a description (default the title) and an
 * object `inputSchema` (default no arguments); annotations are left out (untrusted: the registry
 * gives every app tool `destructiveHint: true`). Malformed entries are dropped; a schema outside
 * the spec 07-commands §10 subset is dropped at registration.
 */
export function appToolDecls(result: unknown): Record<string, AppToolDecl> {
  const listed = isPlainObject(result) && Array.isArray(result["tools"]) ? result["tools"] : [];
  const decls: [string, AppToolDecl][] = [];
  for (const entry of listed) {
    if (decls.length >= MAX_APP_TOOLS) break;
    if (!isPlainObject(entry)) continue;
    const name = entry["name"];
    if (typeof name !== "string" || !APP_TOOL_NAME.test(name)) continue;
    if (decls.some(([seen]) => seen === name)) continue;
    const text = (key: string) => {
      const value = entry[key];
      return typeof value === "string" && value.trim() ? value : undefined;
    };
    const title = (text("title") ?? name).slice(0, 80);
    const schema = entry["inputSchema"];
    const properties = isPlainObject(schema) ? schema["properties"] : undefined;
    const inputSchema = (
      isPlainObject(schema) && schema["type"] === "object"
        ? { ...schema, properties: isPlainObject(properties) ? properties : {} }
        : { type: "object", properties: {} }
    ) as ObjectSchema;
    decls.push([name, { title, description: text("description") ?? title, inputSchema }]);
  }
  return Object.fromEntries(decls);
}

const TEXT = (max: number) => ({ type: "string", maxLength: max }) as const;

/**
 * A `Summary` within the spec 02-card-types §2.1 limits, as the spec 07-commands §10 subset;
 * `facts` hold any JSON (decision 148).
 */
export const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    text: TEXT(140),
    status: {
      type: "object",
      properties: {
        label: TEXT(40),
        tone: { enum: ["neutral", "info", "success", "warning", "danger"] },
      },
      required: ["label", "tone"],
      additionalProperties: false,
    },
    metrics: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: { label: TEXT(40), value: { type: ["string", "number"] }, unit: TEXT(16) },
        required: ["label", "value"],
        additionalProperties: false,
      },
    },
    progress: { type: "number", minimum: 0, maximum: 1 },
    facts: { type: "object" },
  },
  additionalProperties: false,
} as const;

export function isSummary(value: unknown): value is Summary {
  return conforms(SUMMARY_SCHEMA, value) && isJsonValue(value);
}

/** JSON whose serialisation fits `max` characters. */
export function fitsJson(value: unknown, max: number): value is JsonValue {
  return isJsonValue(value) && JSON.stringify(value).length <= max;
}

/** Valid `state` and `summary`, when present (spec 02-card-types §5.1). */
export function isAppState(data: Readonly<Record<string, unknown>>): boolean {
  const { state, summary } = data;
  return (
    (state === undefined || fitsJson(state, MAX_APP_STATE)) && (!summary || isSummary(summary))
  );
}

const ORIGIN = /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i;

/** Why `source` cannot be loaded (spec 02-card-types §5.1, §5.3), or null. */
export function sourceProblem(source: AppSource): string | null {
  const { src, html, connectDomains, resourceDomains } = source;
  if ((src === undefined) === (html === undefined)) return "exactly one of src and html";
  if (src !== undefined && !/^https:\/\/[^\s]+$/i.test(src)) return "src must be an https URL";
  if (html !== undefined && html.length > MAX_APP_HTML) return "html is over 256KB";
  const origins = [...connectDomains, ...resourceDomains];
  return origins.every((o) => ORIGIN.test(o)) ? null : "domains must be exact https origins";
}

/**
 * `getState` and `setState` (spec 02-card-types §5.4): the app reads and writes its own state;
 * `setState` also sets the summary its thumbnail shows. Exposed to the card's frame.
 */
export function appStateActions<D extends AppStateData>(): Record<string, CardActionDef<D>> {
  return {
    getState: cardAction({
      title: "Get app state",
      description: "The app's persisted state (null when it has none).",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: READ_ONLY,
      run: (data: D) => ({ data, result: { state: data.state ?? null } }),
    }),
    setState: cardAction({
      title: "Set app state",
      description:
        "Replaces the app's persisted state (≤ 64KB as JSON) and, when given, the summary its thumbnail shows.",
      inputSchema: {
        type: "object",
        properties: { state: { description: "Any JSON." }, summary: SUMMARY_SCHEMA },
        required: ["state"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      run: (data: D, { state, summary }) => {
        if (!fitsJson(state, MAX_APP_STATE) || (summary && !isSummary(summary))) {
          throw new Error("The state is over 64KB or the summary is invalid");
        }
        return { data: { ...data, state, ...(summary ? { summary } : {}) }, result: null };
      },
    }),
  };
}

const appHost = () => import("./browser/appHost");

/**
 * A third-party card type (spec 02-card-types §5.6) from its manifest: `data` is `AppStateData`,
 * the page is fixed by the manifest, the full view is the iframe host and the thumbnail the
 * persisted summary. Its declared `tools` are registered as `card.<type>.<name>` only while its
 * full view is mounted, proxied to the app. Throws on an invalid source.
 */
export function iframeCardType(manifest: IframeCardManifest): CardTypeDef<AppStateData> {
  const problem = sourceProblem(manifest.source);
  if (problem) throw new Error(`Cannot build card type ${manifest.type}: ${problem}`);
  const { source, tools = {} } = manifest;
  return {
    type: manifest.type,
    label: manifest.label,
    icon: manifest.icon,
    defaultData: () => ({}),
    isValid: (data): data is AppStateData =>
      isPlainObject(data) &&
      Object.keys(data).every((k) => k === "state" || k === "summary") &&
      isAppState(data),
    acceptsChildren: false,
    summarize: (data) => data.summary ?? {},
    actions: appStateActions(),
    iframe: true,
    views: {
      thumbnail: () => appHost().then((m) => m.appThumbnail),
      full: () => appHost().then((m) => m.appFullView(() => source, tools)),
    },
  };
}
