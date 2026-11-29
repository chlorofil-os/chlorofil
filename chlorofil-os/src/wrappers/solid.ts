/**
 * `<ChlorofilWorkspace>` for Solid (decision 222; spec 09-architecture §5.5): the Web
 * Components shell (`<chlorofil-workspace>`, §5.2) as a Solid component, written without JSX (as
 * the Solid adapter). It creates the element, puts every input on it before returning it (so it
 * starts once with them), and keeps each input in step with its own render effect, which sets a
 * property only when it changes identity (wrappers/workspace.ts). Props: the element's inputs in
 * camelCase, `class`, `ref` (the element) and one callback per event, Solid's way
 * (`onFocusChange`, `onThemeChange`, `onSaveError`, `onSyncStatus`, `onToolCalled`,
 * `onWorkspaceChange`, `onError`), each called with the event's `detail`. The element gives
 * `store`, `commands`, `focusCard(id)` and `hold(reason)` through `ref`. The host registers the
 * card types (`registerBuiltInCardTypes` from `@chlorofil-os/elements`, its own) before rendering
 * it, or passes them as `registry`.
 */
import { createRenderEffect, type JSX, onCleanup } from "solid-js";
import type { ChlorofilWorkspace as WorkspaceElement } from "@/elements/workspace";
import {
  applyWorkspaceInputs,
  createWorkspaceElement,
  listenWorkspaceEvents,
  setWorkspaceAttribute,
  setWorkspaceProperty,
  WORKSPACE_ATTRIBUTE_KEYS,
  WORKSPACE_PROPERTY_KEYS,
  type WorkspaceEventDetails,
  type WorkspaceEventKey,
  type WorkspaceInputs,
} from "./workspace";

export type {
  WorkspaceErrorDetail,
  WorkspaceEventDetails,
  WorkspaceInputs,
  WorkspaceRouting,
} from "./workspace";

/** One callback prop per event, `on` + its capitalised name, called with its `detail`. */
export type ChlorofilWorkspaceCallbacks = {
  readonly [K in WorkspaceEventKey as `on${Capitalize<K>}`]?:
    | ((detail: WorkspaceEventDetails[K]) => void)
    | undefined;
};

/** The props of `<ChlorofilWorkspace>`. */
export interface ChlorofilWorkspaceProps extends WorkspaceInputs, ChlorofilWorkspaceCallbacks {
  /** Classes on the `<chlorofil-workspace>` element (it needs a size, e.g. `block h-full`). */
  readonly class?: string | undefined;
  /** The `<chlorofil-workspace>` element, once created. */
  readonly ref?: WorkspaceElement | ((el: WorkspaceElement) => void) | undefined;
}

/** Each event's callback prop. */
const CALLBACKS: Readonly<Record<WorkspaceEventKey, keyof ChlorofilWorkspaceCallbacks>> = {
  focusChange: "onFocusChange",
  themeChange: "onThemeChange",
  saveError: "onSaveError",
  syncStatus: "onSyncStatus",
  toolCalled: "onToolCalled",
  workspaceChange: "onWorkspaceChange",
  error: "onError",
};

export function ChlorofilWorkspace(props: ChlorofilWorkspaceProps): JSX.Element {
  const el = createWorkspaceElement();
  applyWorkspaceInputs(el, props);
  for (const key of WORKSPACE_PROPERTY_KEYS)
    createRenderEffect(() => setWorkspaceProperty(el, key, props[key]));
  for (const key of WORKSPACE_ATTRIBUTE_KEYS)
    createRenderEffect(() => setWorkspaceAttribute(el, key, props[key]));
  createRenderEffect(() => {
    const classes = props.class;
    if (classes === undefined) el.removeAttribute("class");
    else el.setAttribute("class", classes);
  });
  onCleanup(
    listenWorkspaceEvents(el, (key: WorkspaceEventKey, detail: unknown) => {
      const callback = props[CALLBACKS[key]] as ((detail: unknown) => void) | undefined;
      callback?.(detail);
    }),
  );
  if (typeof props.ref === "function") props.ref(el);
  return el;
}
