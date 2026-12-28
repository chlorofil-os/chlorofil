const FIRST_MS = 1000;

/** One pending retry with backoff (spec 06-persistence-sync §8). */
interface Retry {
  /** Runs again after the next delay; nothing while a run is pending. */
  readonly schedule: () => void;
  /** The next delay is the first one again; a pending run stays. */
  readonly reset: () => void;
  /** Cancels the pending run. */
  readonly stop: () => void;
}

/** Runs `run` after 1 s, doubling up to `maxMs`, each ±20% so that clients spread out. */
export function createRetry(run: () => void, maxMs: number): Retry {
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    schedule() {
      if (timer !== undefined) return;
      const delay = Math.min(maxMs, FIRST_MS * 2 ** attempt) * (0.8 + Math.random() * 0.4);
      attempt += 1;
      timer = setTimeout(() => {
        timer = undefined;
        run();
      }, delay);
    },
    reset() {
      attempt = 0;
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
