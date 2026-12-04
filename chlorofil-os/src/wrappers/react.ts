/**
 * `<ChlorofilWorkspace>` for React 18 (decisions 222, 280; spec 09-architecture §5.5): the Web
 * Components shell (`<chlorofil-workspace>`, §5.2) as a React component, written without JSX (as
 * the Solid wrapper). React 18 sets a custom element's props as attributes and reaches its
 * properties only through a ref, after the element is inserted (§5.4), which would start the shell
 * once without its inputs and again with them; so the component creates the element itself, puts
 * every input on it in a layout effect and only then appends it to its host `<div>`, so it starts
 * once with them. Each later render puts the inputs again, setting a property only when it changes
 * identity (wrappers/workspace.ts). The element leaves its host a microtask after the effect's
 * cleanup unless the effect ran again, so `StrictMode`'s second mount keeps it connected. Props:
 * the element's inputs in camelCase, `className` (on the element) and one callback per event,
 * React's way (`onFocusChange`, `onThemeChange`, `onSaveError`, `onSyncStatus`, `onToolCalled`,
 * `onWorkspaceChange`, `onError`), each called with the event's `detail`. The forwarded `ref` is the element, with `store`, `commands`, `ready`,
 * `focusCard(id)` and `hold(reason)`. The host `<div>` is `display: contents` inline, so it takes
 * no part in layout without the host's Tailwind build (the `tailwindcss` peer is optional, decision
 * 279). The host registers the card types (`registerBuiltInCardTypes` from
 * `@chlorofil-os/elements`, its own) before rendering it, or passes them as `registry`.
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
  readonly className?: string | undefined;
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

const CONTENTS = { display: "contents" } as const;

/** The component: the element, its inputs put on it before it is appended to the host. */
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
      const callback = latest.current[CALLBACKS[key]] as ((detail: unknown) => void) | undefined;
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

export const ChlorofilWorkspace = forwardRef<WorkspaceElement, ChlorofilWorkspaceProps>(Workspace);
ChlorofilWorkspace.displayName = "ChlorofilWorkspace";
