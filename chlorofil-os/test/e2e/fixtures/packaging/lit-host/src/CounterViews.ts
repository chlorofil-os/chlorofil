/**
 * The counter's views (spec 03-views §1), Lit elements with a `ctx` property, rendering into their
 * own light DOM so the Tailwind utilities apply. The tile reads the summary; the full view reads
 * `ctx.data` and changes it through `ctx.callAction`. Defined when this module loads.
 */
import { html, LitElement, type PropertyDeclarations } from "lit";
import type { FullContext, ThumbnailContext } from "@chlorofil-os/core";
import type { CounterData } from "./counter";

export const COUNTER_THUMBNAIL_TAG = "counter-thumbnail";
export const COUNTER_FULL_TAG = "counter-full";

/** Tile body: the count from the summary. */
class CounterThumbnail extends LitElement {
  static override properties: PropertyDeclarations = { ctx: { attribute: false } };
  declare ctx: ThumbnailContext;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render(): unknown {
    return html`<p class="text-3xl font-semibold tabular-nums">${this.ctx.summary.text}</p>`;
  }
}

/** Stage: the count and a button that adds one. */
class CounterFull extends LitElement {
  static override properties: PropertyDeclarations = { ctx: { attribute: false } };
  declare ctx: FullContext<CounterData>;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render(): unknown {
    return html`<div class="flex items-center gap-4 p-6">
      <output aria-label="Count" class="min-w-16 text-center text-4xl font-semibold tabular-nums">${this.ctx.data.count}</output>
      <button
        type="button"
        class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        ?disabled=${this.ctx.readOnly}
        @click=${() => this.ctx.callAction("add", { by: 1 })}
      >
        Add one
      </button>
    </div>`;
  }
}

if (!customElements.get(COUNTER_THUMBNAIL_TAG))
  customElements.define(COUNTER_THUMBNAIL_TAG, CounterThumbnail);
if (!customElements.get(COUNTER_FULL_TAG)) customElements.define(COUNTER_FULL_TAG, CounterFull);
