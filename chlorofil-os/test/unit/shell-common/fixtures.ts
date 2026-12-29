/**
 * Shared setup for the controller unit tests (plan decision 229), beside the core tests' fixtures.
 */
import { createValue } from "@/core";
import type { Boot } from "@/shell-common/boot";
import type { harness } from "../core/fixtures";

/** Resolves after the pending timers' turn, when a tool call a controller did not await has run. */
export const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The parts of a boot a shell model reads, on one workspace `w`; `storage` its adapter's extras. */
export function bootOf(from: ReturnType<typeof harness>, storage: object = {}): Boot {
  const root = {
    active: "w",
    activeTenant: "local",
    tenants: [],
    directory: [{ id: "w", title: "W" }],
  };
  return {
    ...from,
    storage: { workspace: storage },
    persistence: {},
    purged: 0,
    assistantScope: createValue(null),
    workspaces: {
      root: { getState: () => root, subscribe: () => () => undefined },
      storage: createValue({ workspace: storage }),
      known: (id: string) => id === "w",
      redeem: () => Promise.resolve("expired"),
    },
  } as unknown as Boot;
}
