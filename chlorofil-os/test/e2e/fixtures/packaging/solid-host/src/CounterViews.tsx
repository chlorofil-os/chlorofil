/**
 * The counter's views (spec 03-views §1), Solid components taking `ctx` as an accessor. The tile
 * reads the summary; the full view reads `ctx().data` and changes it through `ctx().callAction`.
 */
import type { JSX } from "solid-js";
import type { FullContext, ThumbnailContext } from "@chlorofil-os/core";
import type { CounterData } from "./counter";

/** Tile body: the count from the summary. */
export function CounterThumbnail(props: { ctx: () => ThumbnailContext }): JSX.Element {
  return <p class="text-3xl font-semibold tabular-nums">{props.ctx().summary.text}</p>;
}

/** Stage: the count and a button that adds one. */
export function CounterFull(props: { ctx: () => FullContext<CounterData> }): JSX.Element {
  return (
    <div class="flex items-center gap-4 p-6">
      <output aria-label="Count" class="min-w-16 text-center text-4xl font-semibold tabular-nums">
        {props.ctx().data.count}
      </output>
      <button
        type="button"
        class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        disabled={props.ctx().readOnly}
        onClick={() => props.ctx().callAction("add", { by: 1 })}
      >
        Add one
      </button>
    </div>
  );
}
