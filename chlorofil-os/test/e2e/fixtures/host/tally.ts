/**
 * Sample plugin (e2e fixture, plan decision 147): a card type written against the public plugin
 * API alone (`@/core/pluginApi`), with no framework and outside `src/`. An app registers it with
 * `registerCardType(tallyType)` before mounting; without it, its cards show as Unknown type with
 * their data kept. Inline SVG icon, a summary for the thumbnail and rollups (`facts`), one action
 * for the view, the palette and the assistant, and views styled only with the theme tokens.
 */
import {
  cardAction,
  type CardTypeDef,
  type CardView,
  type FullContext,
  MUTATING,
  type ThumbnailContext,
} from "@/core/pluginApi";

export interface TallyData {
  readonly count: number;
}

const isTally = (data: unknown): data is TallyData =>
  typeof data === "object" &&
  data !== null &&
  Number.isInteger((data as { count?: unknown }).count);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: string, text = "") {
  const node = document.createElement(tag);
  node.style.cssText = style;
  node.textContent = text;
  return node;
}

const tallyThumbnail: CardView<ThumbnailContext> = {
  mount(container, ctx) {
    const text = el(
      "p",
      "margin:0;font-size:24px;font-weight:600;color:hsl(var(--card-foreground))",
    );
    text.setAttribute("data-tally", "thumbnail");
    const render = (next: ThumbnailContext) => {
      text.textContent = next.summary.text ?? "";
    };
    render(ctx);
    container.append(text);
    return { update: render, unmount: () => text.remove() };
  },
};

const tallyFull: CardView<FullContext<TallyData>> = {
  mount(container, ctx) {
    let current = ctx;
    const root = el(
      "div",
      "display:flex;align-items:center;gap:16px;padding:16px;border-radius:var(--radius);border:1px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--card-foreground))",
    );
    root.setAttribute("data-tally", "full");
    const value = el("output", "font-size:32px;font-weight:600");
    const add = el(
      "button",
      "padding:6px 12px;border-radius:calc(var(--radius) - 4px);border:0;background:hsl(var(--primary));color:hsl(var(--primary-foreground));font:inherit;cursor:pointer",
      "Add one",
    );
    add.type = "button";
    root.append(value, add);
    container.append(root);
    const render = () => {
      value.textContent = String(current.data.count);
      add.disabled = current.readOnly;
    };
    render();
    add.addEventListener("click", () => current.callAction("add", { by: 1 }), {
      signal: ctx.signal,
    });
    return {
      update(next) {
        current = next;
        render();
      },
      unmount: () => root.remove(),
    };
  },
};

export const tallyType: CardTypeDef<TallyData> = {
  type: "tally",
  label: "Tally",
  icon: {
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4v16M10 4v16M15 4v16M3 15l18-6"/></svg>',
  },
  defaultData: () => ({ count: 0 }),
  isValid: isTally,
  acceptsChildren: false,
  summarize: (data) => ({ text: `Tally ${data.count}`, facts: { "tally.count": data.count } }),
  describe: (data) => `Tally at ${data.count}`,
  actions: {
    add: cardAction({
      title: "Add to tally",
      description: "Adds `by` (default 1) to the tally and returns the new count.",
      inputSchema: {
        type: "object",
        properties: { by: { type: "integer", minimum: -100, maximum: 100 } },
        additionalProperties: false,
      },
      annotations: MUTATING,
      run: (data: TallyData, { by = 1 }) => ({
        data: { count: data.count + by },
        result: { count: data.count + by },
      }),
    }),
  },
  views: { thumbnail: tallyThumbnail, full: tallyFull },
};
