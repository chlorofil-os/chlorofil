/**
 * Shared setup for the controller unit tests (plan decision 229), beside the core tests' fixtures.
 */

/** Resolves after the pending timers' turn, when a tool call a controller did not await has run. */
export const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
