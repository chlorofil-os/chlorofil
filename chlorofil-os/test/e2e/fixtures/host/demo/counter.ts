/**
 * The `counter` demo card types: one per non-React framework, each the same
 * counter written in that framework and mounted through its adapter (spec 03-views §2). The
 * definitions hold no framework code; each type's views are a lazy import, so its runtime is its
 * own chunk and loads on the first mount of one of its cards (spec 05-shell §10, 03-views §2.1).
 * E2e fixtures (plan decision 147), registered by the host pages (`../types.ts`).
 */
import {
  type CardTypeDef,
  type CardView,
  type FullContext,
  isPlainObject,
  type ThumbnailContext,
} from "@/core";

export interface CounterData {
  readonly count: number;
}

/** What a demo's views module exports. */
export interface CounterViews {
  readonly thumbnail: CardView<ThumbnailContext>;
  readonly full: CardView<FullContext<CounterData>>;
}

/** The demo views' classes: theme tokens through the `chlorofil` preset (spec 05-shell §8). */
export const DEMO_CLASSES = {
  box: "flex flex-col gap-2 p-4 text-sm text-card-foreground",
  heading: "text-base font-semibold",
  muted: "text-muted-foreground",
  button:
    "self-start rounded-md border border-border bg-secondary px-3 py-1.5 text-secondary-foreground hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  thumbnail: "text-sm text-card-foreground",
} as const;

/** The full view's increment: one `setData` on the card's own data. */
export const increment = (prev: CounterData): CounterData => ({ count: prev.count + 1 });

function isCounterData(data: unknown): data is CounterData {
  return isPlainObject(data) && Number.isInteger(data["count"]);
}

/** A `counter` type named `type`, its thumbnail and full view loaded by `load`. */
export function counterType(
  type: string,
  label: string,
  load: () => Promise<CounterViews>,
): CardTypeDef<CounterData> {
  return {
    type,
    label,
    icon: { name: "hash" },
    defaultData: () => ({ count: 0 }),
    isValid: isCounterData,
    acceptsChildren: false,
    summarize: (data) => ({ text: `Count: ${data.count}` }),
    describe: (data) => `${label} count ${data.count}`,
    views: {
      thumbnail: () => load().then((views) => views.thumbnail),
      full: () => load().then((views) => views.full),
    },
  };
}
