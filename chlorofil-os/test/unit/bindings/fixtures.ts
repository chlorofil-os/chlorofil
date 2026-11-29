/**
 * Shared setup for the binding unit tests (plan decision 222): the base controller every binding
 * is driven with and its slice.
 */
import { createController } from "@/shell-common/controller";

/** A base controller over `{ count, label }` whose start and stop are counted. */
export function counter() {
  let starts = 0;
  let stops = 0;
  const parts = createController({ count: 0, label: "zero" }, () => {
    starts += 1;
    return () => {
      stops += 1;
    };
  });
  return { ...parts, started: () => ({ starts, stops }) };
}

/** The label slice of a counter. */
export const labelOf = (now: { label: string }) => now.label;
