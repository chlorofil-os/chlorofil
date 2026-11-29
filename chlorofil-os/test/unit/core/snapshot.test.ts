/**
 * The subscribe / snapshot interface the framework bindings read (core/snapshot.ts, plan decisions
 * 222, 229): `watchSnapshot` reports slice changes only, not at once, with the previous slice.
 */
import { describe, expect, it } from "vitest";
import { type SnapshotSource, watchSnapshot } from "@/core/snapshot";

/** A hand-made source over `{ a, b }` with a `set` that notifies on every call. */
function source(initial: { a: number; b: number }) {
  let current = initial;
  const listeners = new Set<() => void>();
  const value: SnapshotSource<{ a: number; b: number }> = {
    snapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const set = (next: { a: number; b: number }) => {
    current = next;
    for (const listener of [...listeners]) listener();
  };
  return { value, set, listeners };
}

describe("watchSnapshot", () => {
  it("calls back on a change of the slice with the previous slice, not at once", () => {
    const { value, set } = source({ a: 1, b: 1 });
    const seen: [number, number][] = [];
    watchSnapshot(
      value,
      (now) => now.a,
      (next, previous) => seen.push([next, previous]),
    );
    expect(seen).toEqual([]);
    set({ a: 1, b: 2 });
    expect(seen).toEqual([]);
    set({ a: 3, b: 2 });
    set({ a: 4, b: 2 });
    expect(seen).toEqual([
      [3, 1],
      [4, 3],
    ]);
  });

  it("unsubscribes from the source", () => {
    const { value, set, listeners } = source({ a: 1, b: 1 });
    const seen: number[] = [];
    const off = watchSnapshot(
      value,
      (now) => now.a,
      (next) => seen.push(next),
    );
    expect(listeners.size).toBe(1);
    off();
    expect(listeners.size).toBe(0);
    set({ a: 2, b: 1 });
    expect(seen).toEqual([]);
  });
});
