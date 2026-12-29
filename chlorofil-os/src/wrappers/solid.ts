/**
 * `<ChlorofilWorkspace>` for Solid (spec 09-architecture §5.5): the Web Components shell as a Solid
 * component, written without JSX. It puts every input on the element before returning it, so it
 * starts once with them, and keeps each in step with its own render effect.
 *
 * Props: the element's inputs in camelCase, `class`, `ref` (the element, with `store`, `commands`,
 * `focusCard(id)` and `hold(reason)`) and one callback per event (`onFocusChange`, `onError`, …),
 * called with the event's `detail`. The host registers the card types (`registerBuiltInCardTypes`
 * from `@chlorofil-os/elements`, its own) before rendering it, or passes them as `registry`.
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
  type ChlorofilWorkspaceCallbacks,
  WORKSPACE_CALLBACKS,
  type WorkspaceEventKey,
  type WorkspaceInputs,
} from "./workspace";

export type {
  ChlorofilWorkspaceCallbacks,
  WorkspaceErrorDetail,
  WorkspaceEventDetails,
  WorkspaceInputs,
  WorkspaceRouting,
} from "./workspace";

export interface ChlorofilWorkspaceProps extends WorkspaceInputs, ChlorofilWorkspaceCallbacks {
  /** Classes on the `<chlorofil-workspace>` element (it needs a size, e.g. `block h-full`). */
  readonly class?: string | undefined;
  /** The `<chlorofil-workspace>` element, once created. */
  readonly ref?: WorkspaceElement | ((el: WorkspaceElement) => void) | undefined;
}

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
      const callback = props[WORKSPACE_CALLBACKS[key]] as ((detail: unknown) => void) | undefined;
      callback?.(detail);
    }),
  );
  if (typeof props.ref === "function") props.ref(el);
  return el;
}
