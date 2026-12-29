/**
 * React adapter (spec 03-views §2): turns a React component taking `{ ctx }` into a DOM-level card
 * view with its own React root, so no React context crosses into the card. `mount` and `update`
 * render synchronously, so a view is complete when they return and a render error reaches the host
 * as a throw. `unmount` runs at once, so the component's cleanups (a final `setData`) run before
 * the host closes `ctx`. The host must not call any of them while React is rendering or committing.
 */
import {
  type ComponentType,
  createElement,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type {
  CardQuery,
  CardQueryResult,
  CardView,
  Disposable,
  FullContext,
  LayoutSpec,
  ReadContext,
  Refusal,
} from "@/core";

export function fromReact<C>(Component: ComponentType<{ ctx: C }>): CardView<C> {
  return {
    mount(container, ctx) {
      const root = createRoot(container);
      const render = (next: C) => {
        flushSync(() => root.render(createElement(Component, { ctx: next })));
      };
      render(ctx);
      return {
        update: render,
        unmount: () => root.unmount(),
      };
    },
  };
}

/**
 * Calls `mount(el)` while the returned ref's element is rendered and `active`; the shell fills it.
 */
export function useShellMount<E extends HTMLElement = HTMLDivElement>(
  mount: (el: HTMLElement) => Disposable,
  active = true,
) {
  const ref = useRef<E>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const mounted = mount(el);
    return () => mounted.unmount();
  }, [mount, active]);
  return ref;
}

/**
 * `ctx.mountLayout(el, spec)` while the returned ref's element is rendered and `active`; `spec` is
 * compared by its JSON, so an inline literal does not remount the layout on every render.
 */
export function useLayoutMount(ctx: FullContext, spec: LayoutSpec, active = true) {
  const key = JSON.stringify(spec);
  const stable = useMemo(() => JSON.parse(key) as LayoutSpec, [key]);
  const { mountLayout } = ctx;
  const mount = useCallback((el: HTMLElement) => mountLayout(el, stable), [mountLayout, stable]);
  return useShellMount(mount, active);
}

/**
 * `ctx.query(query)`, re-rendering when its result changes; the query is compared by its JSON, so
 * an inline literal does not resubscribe on every render.
 */
export function useCardQuery(ctx: ReadContext, query: CardQuery): CardQueryResult | Refusal {
  const key = JSON.stringify(query);
  const stable = useMemo(() => JSON.parse(key) as CardQuery, [key]);
  const { query: run, watch } = ctx;
  const subscribe = useCallback((notify: () => void) => watch(stable, notify), [watch, stable]);
  return useSyncExternalStore(subscribe, () => run(stable));
}
