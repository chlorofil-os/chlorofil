/**
 * The Svelte 5 counter's views: two `.svelte` components (the only demo with a
 * compiler, `@sveltejs/vite-plugin-svelte`), mounted through `fromSvelte`, which hands them `ctx`
 * as a store (spec 03-views §2).
 */
import type { FullContext, ThumbnailContext } from "@/core";
import { fromSvelte } from "@/adapters/svelte";
import type { CounterData } from "./counter";
import SvelteFull from "./SvelteFull.svelte";
import SvelteThumbnail from "./SvelteThumbnail.svelte";

export const thumbnail = fromSvelte<ThumbnailContext>(SvelteThumbnail);
export const full = fromSvelte<FullContext<CounterData>>(SvelteFull);
