/**
 * The subscribe / snapshot interface every framework binding reads: the shape of a headless shell
 * controller, so a binding depends on core alone and serves any controller, not one per feature.
 */

/** `snapshot()` returns the same object until the value changes. */
export interface SnapshotSource<S> {
  readonly snapshot: () => S;
  /** `listener` runs after every change of the snapshot. Returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
}

/** A `SnapshotSource` with a lifecycle: `start()` attaches it and returns the stop. */
export interface StartableSource<S> extends SnapshotSource<S> {
  readonly start: () => () => void;
}

/**
 * Calls `onChange(next, previous)` whenever `select(snapshot)` changes (by `===`) after a change of
 * `source`, not at once. Returns the unsubscribe.
 */
export function watchSnapshot<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
  onChange: (next: U, previous: U) => void,
): () => void {
  let current = select(source.snapshot());
  return source.subscribe(() => {
    const next = select(source.snapshot());
    if (next === current) return;
    const previous = current;
    current = next;
    onChange(next, previous);
  });
}
