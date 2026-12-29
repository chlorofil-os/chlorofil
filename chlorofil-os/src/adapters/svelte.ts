/**
 * Svelte 5 adapter (spec 03-views §2): mounts a Svelte component with the prop `ctx` as a store,
 * which the component reads as `$ctx`. `update` flushes Svelte's pending work at once, so a render
 * error reaches the host through `ctx.reportError` instead of escaping from Svelte's own microtask.
 * `unmount` returns a promise that resolves at once without an outro; nothing waits for it.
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
