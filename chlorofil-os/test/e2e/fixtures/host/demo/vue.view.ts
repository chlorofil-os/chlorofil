/**
 * The Vue 3 counter's views: setup-function components written with
 * `defineComponent` and `h()`, no SFC compiler, mounted through `fromVue` (spec 03-views §2). The
 * full view throws on a negative count, a render failure the shell shows as "This card failed to
 * render" (spec 03-views §1 rule 5).
 */
import { defineComponent, h } from "vue";
import type { FullContext, ThumbnailContext } from "@/core";
import { fromVue } from "@/adapters/vue";
import { type CounterData, DEMO_CLASSES, increment } from "./counter";

const Thumbnail = defineComponent(
  (props: { ctx: ThumbnailContext }) => () =>
    h("p", { class: DEMO_CLASSES.thumbnail }, `Vue · ${props.ctx.summary.text ?? ""}`),
  { props: ["ctx"] },
);

const Full = defineComponent(
  (props: { ctx: FullContext<CounterData> }) => () => {
    if (props.ctx.data.count < 0) throw new Error("Vue counter: negative count");
    return h("div", { class: DEMO_CLASSES.box, "data-demo": "vue" }, [
      h("p", { class: DEMO_CLASSES.heading }, "Vue 3 counter"),
      h("p", { "data-demo": "count" }, `Count: ${props.ctx.data.count}`),
      h(
        "p",
        { class: DEMO_CLASSES.muted, "data-demo": "path-length" },
        `ctx.path.length: ${props.ctx.path.length}`,
      ),
      h(
        "button",
        { type: "button", class: DEMO_CLASSES.button, onClick: () => props.ctx.setData(increment) },
        "Increment",
      ),
    ]);
  },
  { props: ["ctx"] },
);

export const thumbnail = fromVue<ThumbnailContext>(Thumbnail);
export const full = fromVue<FullContext<CounterData>>(Full);
