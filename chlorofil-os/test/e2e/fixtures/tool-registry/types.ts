/**
 * Phase 5d fixture card types (test/e2e/tool-registry-criteria.mjs), served by the dev server and
 * registered by the suite's scenario module: `fxtr-fixed` (`controls.delete: "never"`, criterion 1)
 * and three views that fail after `mount` returned (criterion 8): a Lit element whose render
 * always throws (its first render runs after `mount`), a Svelte view and a Vue view that throw on
 * the update after the card is renamed to a title with "boom".
 */
import { html, LitElement, type PropertyDeclarations } from "lit";
import { defineComponent, h } from "vue";
import type { CardTypeDef, CardView, FullContext, ThumbnailContext } from "@/core";
import { fromLit } from "@/adapters/lit";
import { fromSvelte } from "@/adapters/svelte";
import { fromVue } from "@/adapters/vue";
import Throws from "./Throws.svelte";

const isObject = (data: unknown): data is Record<string, unknown> =>
  typeof data === "object" && data !== null && !Array.isArray(data);

const text = <C>(label: string): CardView<C> => ({
  mount(container) {
    const p = document.createElement("p");
    p.textContent = label;
    container.append(p);
    return { update() {}, unmount: () => p.remove() };
  },
});

const TAG = "fxtr-lit-throws";

class LitThrows extends LitElement {
  static override properties: PropertyDeclarations = { ctx: { attribute: false } };
  declare ctx: FullContext;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render(): unknown {
    if (this.ctx.meta.title) throw new Error("lit boom");
    return html`<p>never</p>`;
  }
}
if (!customElements.get(TAG)) customElements.define(TAG, LitThrows);

const VueThrows = defineComponent(
  (props: { ctx: FullContext }) => () => {
    if (props.ctx.meta.title.includes("boom")) throw new Error("vue boom");
    return h("p", { "data-fxtr": "vue" }, `Vue view: ${props.ctx.meta.title}`);
  },
  { props: ["ctx"] },
);

const base = (type: string, label: string) => ({
  type,
  label,
  icon: { name: "folder" },
  defaultData: () => ({}),
  isValid: isObject,
  acceptsChildren: false as const,
  summarize: () => ({ text: label }),
});

export const fixedType: CardTypeDef = {
  ...base("fxtr-fixed", "Fixed"),
  controls: { delete: "never" },
  views: { thumbnail: text<ThumbnailContext>("fixed"), full: text<FullContext>("fixed") },
};

export const litType: CardTypeDef = {
  ...base("fxtr-lit", "Lit throws"),
  views: { thumbnail: text<ThumbnailContext>("lit"), full: fromLit<FullContext>(TAG) },
};

export const svelteType: CardTypeDef = {
  ...base("fxtr-svelte", "Svelte throws"),
  views: { thumbnail: text<ThumbnailContext>("svelte"), full: fromSvelte<FullContext>(Throws) },
};

export const vueType: CardTypeDef = {
  ...base("fxtr-vue", "Vue throws"),
  views: { thumbnail: text<ThumbnailContext>("vue"), full: fromVue<FullContext>(VueThrows) },
};

export const P5D_TYPES = [fixedType, litType, svelteType, vueType];
