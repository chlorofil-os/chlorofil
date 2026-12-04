/**
 * `counter`: the host's card type (spec 02-card-types §2): data with a default and a check, a
 * summary for the tile, one action (`card.counter.add`, which the full view's button calls), and
 * Vue single-file components as views through `fromVue`. Registered before the mount (main.ts).
 */
import {
  cardAction,
  type CardTypeDef,
  type FullContext,
  MUTATING,
  type ThumbnailContext,
} from "@chlorofil-os/core";
import { fromVue } from "@chlorofil-os/vue";
import CounterFull from "./CounterFull.vue";
import CounterThumbnail from "./CounterThumbnail.vue";

export interface CounterData {
  readonly count: number;
}

export const COUNTER = "counter";

/** Whole numbers only. */
function isCounter(data: unknown): data is CounterData {
  return (
    typeof data === "object" &&
    data !== null &&
    Number.isInteger((data as { count?: unknown }).count)
  );
}

export const counterType: CardTypeDef<CounterData> = {
  type: COUNTER,
  label: "Counter",
  icon: { name: "hash" },
  defaultData: () => ({ count: 0 }),
  isValid: isCounter,
  acceptsChildren: false,
  summarize: ({ count }) => ({ text: String(count) }),
  actions: {
    add: cardAction({
      title: "Add to counter",
      description: "Adds `by` (default 1, negative to subtract) and returns the new count.",
      inputSchema: {
        type: "object",
        properties: { by: { type: "integer", minimum: -100, maximum: 100 } },
        additionalProperties: false,
      },
      annotations: MUTATING,
      run: (data: CounterData, { by = 1 }) => ({
        data: { count: data.count + by },
        result: { count: data.count + by },
      }),
    }),
  },
  views: {
    thumbnail: fromVue<ThumbnailContext>(CounterThumbnail),
    full: fromVue<FullContext<CounterData>>(CounterFull),
  },
};
