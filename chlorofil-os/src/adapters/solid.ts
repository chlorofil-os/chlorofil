/**
 * Solid adapter (spec 03-views §2): renders a Solid component into the container with its own root;
 * the component gets `ctx` as an accessor backed by a signal. Created with `createComponent`, not
 * JSX, so no Solid JSX transform meets React's.
 */
import { createComponent, createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import type { CardView } from "@/core";

export function fromSolid<C>(Comp: (props: { ctx: () => C }) => JSX.Element): CardView<C> {
  return {
    mount(container, ctx) {
      const [get, set] = createSignal(ctx);
      const dispose = render(() => createComponent(Comp, { ctx: get }), container);
      return {
        update: (next) => set(() => next),
        unmount: dispose,
      };
    },
  };
}
