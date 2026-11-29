/**
 * Svelte 5 adapter (spec 03-views §2): mounts a Svelte component with the prop `ctx` as a store,
 * which the component reads as `$ctx`; `update` sets the store and flushes Svelte's pending work at
 * once (`flushSync`), so a render error of the update reaches the host through `ctx.reportError`
 * (spec 03-views §1 rule 5) instead of escaping from Svelte's own microtask. Each mount is its own
 * instance (spec 03-views §2.1). `unmount` returns a promise that resolves at once without an
 * outro; nothing waits for it.
 */
import { type Component, flushSync, mount, unmount } from "svelte";
import { type Readable, writable } from "svelte/store";
import type { BaseContext, CardView } from "@/core";

export function fromSvelte<C extends BaseContext>(
  Comp: Component<{ ctx: Readable<C> }>,
): CardView<C> {
  return {
    mount(container, ctx) {
      const store = writable(ctx);
      const instance = mount(Comp, { target: container, props: { ctx: store } });
      return {
        update: (next) => {
          store.set(next);
          try {
            flushSync();
          } catch (error) {
            next.reportError(error);
          }
        },
        unmount: () => void unmount(instance),
      };
    },
  };
}
