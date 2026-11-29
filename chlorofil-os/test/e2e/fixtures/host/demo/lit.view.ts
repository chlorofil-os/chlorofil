/**
 * The Lit counter's views: two custom elements with `static properties` (no
 * decorators, no build plugin), rendering into their own light DOM so the Tailwind utilities
 * apply; defined when this module loads and mounted through `fromLit` (spec 03-views §2).
 */
import "./litQuiet";
import { html, LitElement, type PropertyDeclarations } from "lit";
import type { FullContext, ThumbnailContext } from "@/core";
import { fromLit } from "@/adapters/lit";
import { type CounterData, DEMO_CLASSES, increment } from "./counter";

const THUMBNAIL_TAG = "chlorofil-demo-lit-thumbnail";
const FULL_TAG = "chlorofil-demo-lit-full";

class LitThumbnail extends LitElement {
  static override properties: PropertyDeclarations = { ctx: { attribute: false } };
  declare ctx: ThumbnailContext;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render(): unknown {
    return html`<p class=${DEMO_CLASSES.thumbnail}>Lit · ${this.ctx.summary.text ?? ""}</p>`;
  }
}

class LitFull extends LitElement {
  static override properties: PropertyDeclarations = { ctx: { attribute: false } };
  declare ctx: FullContext<CounterData>;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render(): unknown {
    return html`<div class=${DEMO_CLASSES.box} data-demo="lit">
      <p class=${DEMO_CLASSES.heading}>Lit counter</p>
      <p data-demo="count">Count: ${this.ctx.data.count}</p>
      <p class=${DEMO_CLASSES.muted} data-demo="path-length">
        ctx.path.length: ${this.ctx.path.length}
      </p>
      <button
        type="button"
        class=${DEMO_CLASSES.button}
        @click=${() => this.ctx.setData(increment)}
      >
        Increment
      </button>
    </div>`;
  }
}

if (!customElements.get(THUMBNAIL_TAG)) customElements.define(THUMBNAIL_TAG, LitThumbnail);
if (!customElements.get(FULL_TAG)) customElements.define(FULL_TAG, LitFull);

export const thumbnail = fromLit<ThumbnailContext>(THUMBNAIL_TAG);
export const full = fromLit<FullContext<CounterData>>(FULL_TAG);
