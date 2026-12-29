/**
 * Vue 3 adapter (spec 03-views §2): turns a Vue component taking the prop `ctx` into a DOM-level
 * card view with its own app per mount, so no Vue `provide` crosses into the card. The app mounts
 * into an element inside the container, so Vue's `data-v-app` never lands on the shell's container.
 * Root props are not reactive, so `ctx` lives in a `shallowRef`; Vue re-renders on its own
 * scheduler, not synchronously. Every error Vue catches goes to `ctx.reportError`. Components are
 * typed setup-function components
 * (`defineComponent((props: { ctx: C }) => …, { props: ["ctx"] })`), so the `ctx` prop must match
 * `C`.
 */
import {
  type Component,
  createApp,
  type DefineSetupFnComponent,
  h,
  type ShallowRef,
  shallowRef,
} from "vue";
import type { BaseContext, CardView } from "@/core";

/** What `defineComponent((props: { ctx: C }) => …)` returns: no emits, no typed slots. */
export type VueView<C> = DefineSetupFnComponent<
  { ctx: C },
  // eslint-disable-next-line @typescript-eslint/no-generated-empty-object-type
  Record<never, never>,
  // eslint-disable-next-line @typescript-eslint/no-generated-empty-object-type
  Record<never, never>
>;

export function fromVue<C extends BaseContext>(Comp: VueView<C>): CardView<C> {
  return {
    mount(container, ctx) {
      const current = shallowRef(ctx) as ShallowRef<C>;
      const app = createApp({ render: () => h(Comp as Component, { ctx: current.value }) });
      app.config.errorHandler = ctx.reportError;
      const host = document.createElement("div");
      host.className = "contents";
      container.append(host);
      try {
        app.mount(host);
      } catch (error) {
        host.remove();
        throw error;
      }
      return {
        update: (next) => {
          current.value = next;
        },
        unmount: () => {
          app.unmount();
          host.remove();
        },
      };
    },
  };
}
