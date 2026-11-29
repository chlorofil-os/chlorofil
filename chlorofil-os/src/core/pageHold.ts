/**
 * Page holds (spec 05-shell §1.5, decision 195): long-running work of an app (an upload that goes
 * on after its card view closed) holds the page, so the shell shows why in its chrome and asks the
 * browser to confirm leaving. One `PageHolds` per mount; framework-free, no DOM: the shells observe
 * it and wire the indicator and the `beforeunload` guard themselves.
 */
import { createValue } from "./store";

/** One hold: `release()` ends it (idempotent). */
export interface PageHold {
  release(): void;
}

/** An active hold: its id (unique per `PageHolds`) and the reason the shell shows. */
export interface HoldEntry {
  readonly id: number;
  readonly reason: string;
}

/** A mount's holds: take one, read the active ones (oldest first), follow changes. */
export interface PageHolds {
  readonly hold: (reason: string) => PageHold;
  /** The active holds, oldest first; a new frozen array on every change, the same one otherwise. */
  readonly get: () => readonly HoldEntry[];
  /** Called after every hold taken or released; returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
}

/** A hold that holds nothing: what `ctx.holdPage` returns without a shell or after unmount. */
export const NO_HOLD: PageHold = Object.freeze({ release: () => undefined });

/** An empty set of holds. */
export function createPageHolds(): PageHolds {
  const value = createValue<readonly HoldEntry[]>(Object.freeze([]));
  let ids = 0;
  return {
    hold: (reason) => {
      ids += 1;
      const entry: HoldEntry = Object.freeze({ id: ids, reason });
      value.set(Object.freeze([...value.get(), entry]));
      let held = true;
      return {
        release: () => {
          if (!held) return;
          held = false;
          value.set(Object.freeze(value.get().filter((e) => e !== entry)));
        },
      };
    },
    get: value.get,
    subscribe: (listener) => value.subscribe(() => listener()),
  };
}
