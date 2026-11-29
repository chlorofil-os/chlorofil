/**
 * `workspace.tick` (spec 04-facts-query §7, decision 163): the wake timer's call when a summary
 * `wakeAt` passes. It records the time in the store-only `tick`, so subscribers read the summaries
 * again (selectors recompute a summary whose `wakeAt` has passed); no card changes, nothing is
 * persisted or logged. The type's `onWake` action is a separate `card.<type>.<action>` call
 * (core/browser/wake.ts).
 */
import type { CommandRegistry } from "../commandTypes";
import { MUTATING } from "./common";

export const TICK_TOOL = "workspace.tick";

/** Registers the tool; returns its unregister function in a list. */
export function registerWakeTool(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: TICK_TOOL,
      title: "Wake summaries",
      description:
        "Records that a card summary's wakeAt passed at the given ISO time, so views read the recomputed summaries. Called by the wake timer.",
      inputSchema: {
        type: "object",
        properties: { at: { type: "string", format: "date-time" } },
        required: ["at"],
        additionalProperties: false,
      },
      annotations: { ...MUTATING, idempotentHint: true },
      exposedTo: ["ui"],
      sync: true,
      handler: ({ at }, env) => {
        env.dispatch({ type: "tick", at });
        return null;
      },
      _meta: {
        "chlorofil/action": "tick",
        "chlorofil/clientOnly": true,
        "chlorofil/unaudited": true,
      },
    }),
  ];
}
