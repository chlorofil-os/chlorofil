/**
 * Custom element adapter (spec 03-views §2): any custom element with a `ctx` property, Lit or not
 * (an Angular Elements component too). The lazy `views` module defines the tag, so it is defined
 * before `mount`; `update` sets the property and the element re-renders on its own schedule. A Lit
 * element renders after `mount` and `update` return (its first render once appended), so a rejected
 * `updateComplete` goes to `ctx.reportError` (spec 03-views §1 rule 5) and is never unhandled.
 */
import type { BaseContext, CardView } from "@/core";

/** A custom element taking `ctx`; a Lit element also has `updateComplete`. */
type CtxElement<C> = HTMLElement & { ctx: C; updateComplete?: Promise<unknown> };

export function fromLit<C extends BaseContext>(tagName: string): CardView<C> {
  return {
    mount(container, ctx) {
      const el = document.createElement(tagName) as CtxElement<C>;
      const watch = (next: C) => {
        void el.updateComplete?.catch(next.reportError);
      };
      el.ctx = ctx;
      container.append(el);
      watch(ctx);
      return {
        update: (next) => {
          el.ctx = next;
          watch(next);
        },
        unmount: () => el.remove(),
      };
    },
  };
}
