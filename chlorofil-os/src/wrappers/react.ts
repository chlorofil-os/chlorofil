/**
 * `<ChlorofilWorkspace>` for React 18 (spec 09-architecture §5.5): the Web Components shell as a
 * React component. React 18 sets a custom element's props as attributes and reaches its properties
 * only through a ref, after the element is inserted, which would start the shell once without its
 * inputs and again with them; so the component creates the element itself, puts every input on it
 * and only then appends it to its host `<div>`. That `<div>` is `display: contents` inline, so it
 * takes no part in layout without the host's Tailwind build.
 *
 * Props: the element's inputs in camelCase, `className` and one callback per event
 * (`onFocusChange`, `onError`, …), called with the event's `detail`. The forwarded `ref` is the
 * element, with `store`, `commands`, `ready`, `focusCard(id)` and `hold(reason)`. The host
 * registers the card types (`registerBuiltInCardTypes` from `@chlorofil-os/elements`, its own)
 * before rendering it, or passes them as `registry`.
 */
import {
  createElement,
  forwardRef,
  type ReactElement,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ChlorofilWorkspace as WorkspaceElement } from "@/elements/workspace";
import {
  applyWorkspaceInputs,
  createWorkspaceElement,
  listenWorkspaceEvents,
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
  readonly className?: string | undefined;
}

const CONTENTS = { display: "contents" } as const;

/**
 * The element leaves its host a microtask after the effect's cleanup unless the effect ran again,
 * so `StrictMode`'s second mount keeps it connected.
 */
function Workspace(props: ChlorofilWorkspaceProps, ref: Ref<WorkspaceElement>): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const leaving = useRef(false);
  const [el] = useState(createWorkspaceElement);
  useImperativeHandle(ref, () => el, [el]);
  useLayoutEffect(() => {
    latest.current = props;
    applyWorkspaceInputs(el, props);
    if (props.className === undefined) el.removeAttribute("class");
    else el.setAttribute("class", props.className);
  });
  useLayoutEffect(() => {
    leaving.current = false;
    const off = listenWorkspaceEvents(el, (key: WorkspaceEventKey, detail: unknown) => {
      const callback = latest.current[WORKSPACE_CALLBACKS[key]] as
        | ((detail: unknown) => void)
        | undefined;
      callback?.(detail);
    });
    if (host.current && el.parentNode !== host.current) host.current.append(el);
    return () => {
      off();
      leaving.current = true;
      queueMicrotask(() => {
        if (leaving.current) el.remove();
      });
    };
  }, [el]);
  return createElement("div", { ref: host, style: CONTENTS });
}

/**
 * The component, built in one pure expression so an app that never renders it drops it and the
 * Web Components shell it creates (decision 328).
 */
export const ChlorofilWorkspace = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ forwardRef<WorkspaceElement, ChlorofilWorkspaceProps>(Workspace),
  { displayName: "ChlorofilWorkspace" },
);
