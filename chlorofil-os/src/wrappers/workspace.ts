/**
 * The framework-free half of the native wrappers around `<chlorofil-workspace>` (spec
 * 09-architecture §5.2, §5.5; decision 222): the inputs every wrapper takes (the element's
 * properties and attributes as camelCase props), how one is put on the element, and the element's
 * events as camelCase names with their `detail` types. Each wrapper (`vue.ts`, `svelte.ts`,
 * `solid.ts`, `lit.ts`) maps these onto its framework's props and events; the element itself, its
 * behaviour and its DOM are the Web Components shell's.
 *
 * A property is set only when its value changes identity, so a re-render passing the same objects
 * never restarts the shell (each property set does, spec 09-architecture §5.2); an unset
 * `registry` or `options` is the shared empty value. An attribute is written as the element reads
 * it: `layout-user-can-change` `"true"` / `"false"`, the rest as text, `undefined` removing it.
 */
import {
  type ErrorInfo,
  FOCUS_CHANGE_EVENT,
  type FocusChangeDetail,
  SAVE_ERROR_EVENT,
  type SaveErrorDetail,
  type ShellLayout,
  type SyncStatus,
  THEME_CHANGE_EVENT,
  type ThemeChangeDetail,
  TOOL_CALLED_EVENT,
  type ToolCalledDetail,
  WORKSPACE_CHANGE_EVENT,
  type WorkspaceChangeDetail,
  type WorkspaceEventMap,
} from "@/core";
import {
  type ChlorofilWorkspace,
  defineChlorofilElements,
  WORKSPACE_TAG,
} from "@/elements/workspace";

/** `routing`: `hash` (default) or `none`, the host owning the URL. */
export type WorkspaceRouting = "hash" | "none";

/** The element's input properties (spec 09-architecture §5.2), each set on it as a property. */
export interface WorkspaceProperties {
  /** Card types registered while the element is connected. */
  readonly registry?: ChlorofilWorkspace["registry"] | undefined;
  /** The workspaces' directory (decision 250), over `options.directory`. */
  readonly directory?: ChlorofilWorkspace["directory"] | undefined;
  /** The boot and shell options of the React mount; the attribute inputs win over them. */
  readonly options?: ChlorofilWorkspace["options"] | undefined;
  /** SVG markup for an icon name (the shell bundles no icon library). */
  readonly iconResolver?: ChlorofilWorkspace["iconResolver"] | undefined;
}

/** The element's attributes (spec 09-architecture §5.2) as camelCase inputs. */
export interface WorkspaceAttributes {
  /** `storage-prefix`, the local directory's key prefix, default `chlorofil`. */
  readonly storagePrefix?: string | undefined;
  readonly routing?: WorkspaceRouting | undefined;
  readonly layout?: ShellLayout | undefined;
  /** `layout-user-can-change`, default true. */
  readonly layoutUserCanChange?: boolean | undefined;
  /** The active workspace the host sets; a change opens it. */
  readonly workspaceId?: string | undefined;
  /** The motion scale (decision 207), over `options.motionScale`; applies in place. */
  readonly motionScale?: number | undefined;
}

/** Everything a wrapper puts on the element. */
export type WorkspaceInputs = WorkspaceProperties & WorkspaceAttributes;

export type WorkspacePropertyKey = keyof WorkspaceProperties;
export type WorkspaceAttributeKey = keyof WorkspaceAttributes;

export const WORKSPACE_PROPERTY_KEYS: readonly WorkspacePropertyKey[] = [
  "registry",
  "directory",
  "options",
  "iconResolver",
];

/** Each attribute input and the attribute it writes. */
export const WORKSPACE_ATTRIBUTE_NAMES: Readonly<Record<WorkspaceAttributeKey, string>> = {
  storagePrefix: "storage-prefix",
  routing: "routing",
  layout: "layout",
  layoutUserCanChange: "layout-user-can-change",
  workspaceId: "workspace-id",
  motionScale: "motion-scale",
};

export const WORKSPACE_ATTRIBUTE_KEYS = Object.keys(
  WORKSPACE_ATTRIBUTE_NAMES,
) as readonly WorkspaceAttributeKey[];

/** The `error` event's `detail` (spec 09-architecture §5.2): the error with its `ErrorInfo`. */
export type WorkspaceErrorDetail = { readonly error: unknown } & ErrorInfo;

/** Each event a wrapper forwards, by its camelCase name: the `detail` it carries. */
export interface WorkspaceEventDetails {
  readonly focusChange: FocusChangeDetail;
  readonly themeChange: ThemeChangeDetail;
  readonly saveError: SaveErrorDetail;
  readonly syncStatus: SyncStatus;
  readonly toolCalled: ToolCalledDetail;
  readonly workspaceChange: WorkspaceChangeDetail;
  readonly error: WorkspaceErrorDetail;
}

export type WorkspaceEventKey = keyof WorkspaceEventDetails;

/** React's and Solid's callback props: one per event, `on` + its capitalised name, called with its `detail`. */
export type ChlorofilWorkspaceCallbacks = {
  readonly [K in WorkspaceEventKey as `on${Capitalize<K>}`]?:
    | ((detail: WorkspaceEventDetails[K]) => void)
    | undefined;
};

/** Each event's callback prop. */
export const WORKSPACE_CALLBACKS: Readonly<
  Record<WorkspaceEventKey, keyof ChlorofilWorkspaceCallbacks>
> = {
  focusChange: "onFocusChange",
  themeChange: "onThemeChange",
  saveError: "onSaveError",
  syncStatus: "onSyncStatus",
  toolCalled: "onToolCalled",
  workspaceChange: "onWorkspaceChange",
  error: "onError",
};

/** Each forwarded event's DOM name: the outbound events (spec 09-architecture §6) and `error`. */
export const WORKSPACE_EVENT_NAMES = {
  focusChange: FOCUS_CHANGE_EVENT,
  themeChange: THEME_CHANGE_EVENT,
  saveError: SAVE_ERROR_EVENT,
  syncStatus: "chlorofil-sync-status",
  toolCalled: TOOL_CALLED_EVENT,
  workspaceChange: WORKSPACE_CHANGE_EVENT,
  error: "error",
} as const satisfies Record<WorkspaceEventKey, keyof WorkspaceEventMap | "error">;

export const WORKSPACE_EVENT_KEYS = Object.keys(
  WORKSPACE_EVENT_NAMES,
) as readonly WorkspaceEventKey[];

const NO_TYPES: ChlorofilWorkspace["registry"] = [];
const NO_OPTIONS: ChlorofilWorkspace["options"] = {};

/** A property's value as the element takes it: `registry` and `options` never undefined. */
export function workspacePropertyValue<K extends WorkspacePropertyKey>(
  key: K,
  value: WorkspaceProperties[K],
): ChlorofilWorkspace[K] {
  if (key === "registry") return (value ?? NO_TYPES) as ChlorofilWorkspace[K];
  if (key === "options") return (value ?? NO_OPTIONS) as ChlorofilWorkspace[K];
  return value as ChlorofilWorkspace[K];
}

/** An attribute input as the attribute's text; undefined = the attribute absent. */
export function workspaceAttributeValue(
  value: WorkspaceAttributes[WorkspaceAttributeKey],
): string | undefined {
  if (value === undefined) return undefined;
  return String(value);
}

/** Every attribute input of `inputs` by its attribute name, absent ones as undefined. */
export function workspaceAttributes(
  inputs: WorkspaceAttributes,
): Readonly<Record<string, string | undefined>> {
  return Object.fromEntries(
    WORKSPACE_ATTRIBUTE_KEYS.map((key) => [
      WORKSPACE_ATTRIBUTE_NAMES[key],
      workspaceAttributeValue(inputs[key]),
    ]),
  );
}

/** Sets property `key` on `el` unless it already holds that value. */
export function setWorkspaceProperty<K extends WorkspacePropertyKey>(
  el: ChlorofilWorkspace,
  key: K,
  value: WorkspaceProperties[K],
): void {
  const next = workspacePropertyValue(key, value);
  if (el[key] !== next) el[key] = next;
}

/** Writes attribute input `key` on `el` unless it already reads so. */
export function setWorkspaceAttribute<K extends WorkspaceAttributeKey>(
  el: ChlorofilWorkspace,
  key: K,
  value: WorkspaceAttributes[K],
): void {
  const name = WORKSPACE_ATTRIBUTE_NAMES[key];
  const next = workspaceAttributeValue(value) ?? null;
  if (el.getAttribute(name) === next) return;
  if (next === null) el.removeAttribute(name);
  else el.setAttribute(name, next);
}

/** Puts every input of `inputs` on `el` (properties and attributes alike). */
export function applyWorkspaceInputs(el: ChlorofilWorkspace, inputs: WorkspaceInputs): void {
  for (const key of WORKSPACE_PROPERTY_KEYS) setWorkspaceProperty(el, key, inputs[key]);
  for (const key of WORKSPACE_ATTRIBUTE_KEYS) setWorkspaceAttribute(el, key, inputs[key]);
}

/** The `detail` of a forwarded event (a `CustomEvent`'s; undefined for any other event). */
export function workspaceEventDetail<K extends WorkspaceEventKey>(
  _key: K,
  event: Event,
): WorkspaceEventDetails[K] {
  return (event instanceof CustomEvent ? event.detail : undefined) as WorkspaceEventDetails[K];
}

/**
 * Listens to every forwarded event on `el`, calling `handler` with its camelCase name and
 * `detail`; returns the function that stops listening.
 */
export function listenWorkspaceEvents(
  el: EventTarget,
  handler: <K extends WorkspaceEventKey>(key: K, detail: WorkspaceEventDetails[K]) => void,
): () => void {
  const listeners = WORKSPACE_EVENT_KEYS.map((key) => {
    const listener = (event: Event) => handler(key, workspaceEventDetail(key, event));
    el.addEventListener(WORKSPACE_EVENT_NAMES[key], listener);
    return () => el.removeEventListener(WORKSPACE_EVENT_NAMES[key], listener);
  });
  return () => {
    for (const off of listeners) off();
  };
}

/**
 * Defines the Web Components shell's elements (once per page) and returns a new, not yet
 * connected `<chlorofil-workspace>`, so the inputs are on it before its first start.
 */
export function createWorkspaceElement(): ChlorofilWorkspace {
  defineChlorofilElements();
  return document.createElement(WORKSPACE_TAG);
}
