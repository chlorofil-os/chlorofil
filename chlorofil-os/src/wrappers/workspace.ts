/**
 * The framework-free half of the wrappers around `<chlorofil-workspace>` (spec 09-architecture
 * §5.2, §5.5): the inputs every wrapper takes, how one is put on the element, and the element's
 * events with their `detail` types.
 *
 * A property is set only when its value changes identity, since each set restarts the shell; an
 * unset `registry` or `options` is the shared empty value. An attribute is written as the element
 * reads it, `undefined` removing it.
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

/** The element's input properties, each set on it as a property. */
export interface WorkspaceProperties {
  /** Card types registered while the element is connected. */
  readonly registry?: ChlorofilWorkspace["registry"] | undefined;
  /** The workspaces' directory, over `options.directory`. */
  readonly directory?: ChlorofilWorkspace["directory"] | undefined;
  /** The boot and shell options of the React mount; the attribute inputs win over them. */
  readonly options?: ChlorofilWorkspace["options"] | undefined;
  /** SVG markup for an icon name (the shell bundles no icon library). */
  readonly iconResolver?: ChlorofilWorkspace["iconResolver"] | undefined;
}

/** The element's attributes as camelCase inputs. */
export interface WorkspaceAttributes {
  /** `storage-prefix`, the local directory's key prefix, default `chlorofil`. */
  readonly storagePrefix?: string | undefined;
  readonly routing?: WorkspaceRouting | undefined;
  readonly layout?: ShellLayout | undefined;
  /** `layout-user-can-change`, default true. */
  readonly layoutUserCanChange?: boolean | undefined;
  /** The active workspace the host sets; a change opens it. */
  readonly workspaceId?: string | undefined;
  /** Over `options.motionScale`; applies in place. */
  readonly motionScale?: number | undefined;
}

export type WorkspaceInputs = WorkspaceProperties & WorkspaceAttributes;

export type WorkspacePropertyKey = keyof WorkspaceProperties;
export type WorkspaceAttributeKey = keyof WorkspaceAttributes;

export const WORKSPACE_PROPERTY_KEYS: readonly WorkspacePropertyKey[] = [
  "registry",
  "directory",
  "options",
  "iconResolver",
];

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

/** The `error` event's `detail`: the error with its `ErrorInfo`. */
export type WorkspaceErrorDetail = { readonly error: unknown } & ErrorInfo;

/** The `detail` each forwarded event carries, by its camelCase name. */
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

/** React's and Solid's callback props: one per event, called with its `detail`. */
export type ChlorofilWorkspaceCallbacks = {
  readonly [K in WorkspaceEventKey as `on${Capitalize<K>}`]?:
    | ((detail: WorkspaceEventDetails[K]) => void)
    | undefined;
};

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

/** The outbound events and `error`, by their DOM names. */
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

/** `registry` and `options` are never undefined on the element. */
export function workspacePropertyValue<K extends WorkspacePropertyKey>(
  key: K,
  value: WorkspaceProperties[K],
): ChlorofilWorkspace[K] {
  if (key === "registry") return (value ?? NO_TYPES) as ChlorofilWorkspace[K];
  if (key === "options") return (value ?? NO_OPTIONS) as ChlorofilWorkspace[K];
  return value as ChlorofilWorkspace[K];
}

/** Undefined = the attribute absent. */
export function workspaceAttributeValue(
  value: WorkspaceAttributes[WorkspaceAttributeKey],
): string | undefined {
  if (value === undefined) return undefined;
  return String(value);
}

/** Every attribute input by its attribute name, absent ones as undefined. */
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

export function setWorkspaceProperty<K extends WorkspacePropertyKey>(
  el: ChlorofilWorkspace,
  key: K,
  value: WorkspaceProperties[K],
): void {
  const next = workspacePropertyValue(key, value);
  if (el[key] !== next) el[key] = next;
}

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

export function applyWorkspaceInputs(el: ChlorofilWorkspace, inputs: WorkspaceInputs): void {
  for (const key of WORKSPACE_PROPERTY_KEYS) setWorkspaceProperty(el, key, inputs[key]);
  for (const key of WORKSPACE_ATTRIBUTE_KEYS) setWorkspaceAttribute(el, key, inputs[key]);
}

/** Undefined for an event that is no `CustomEvent`. */
export function workspaceEventDetail<K extends WorkspaceEventKey>(
  _key: K,
  event: Event,
): WorkspaceEventDetails[K] {
  return (event instanceof CustomEvent ? event.detail : undefined) as WorkspaceEventDetails[K];
}

/**
 * Calls `handler` with each forwarded event's camelCase name and `detail`; returns the function
 * that stops listening.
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
 * A new, not yet connected `<chlorofil-workspace>`, so the inputs are on it before its first start.
 */
export function createWorkspaceElement(): ChlorofilWorkspace {
  defineChlorofilElements();
  return document.createElement(WORKSPACE_TAG);
}
