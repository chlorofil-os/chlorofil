/**
 * Framework-neutral store (spec 09-architecture §3). Bindings read it through `subscribe` /
 * `getState`.
 */

export interface Store<S, A> {
  readonly getState: () => S;
  readonly dispatch: (action: A) => void;
  /** Returns unsubscribe. */
  readonly subscribe: (listener: (state: S) => void) => () => void;
  /** True while a dispatch runs its reducer or notifies listeners. */
  readonly isDispatching: () => boolean;
}

export function createStore<S, A>(reducer: (s: S, a: A) => S, initial: S): Store<S, A> {
  let state = initial;
  const listeners = new Set<(state: S) => void>();
  const queue: A[] = [];
  let notifying = false;

  /** Stable closures: React resubscribes whenever `subscribe` changes identity. */
  const getState = (): S => state;

  const subscribe = (listener: (state: S) => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  /**
   * A dispatch from inside a listener is queued and applied after the current pass. Rejected
   * actions return the same object and notify nobody (spec 01-model §3). A throwing listener does
   * not stop the others or drop queued actions: it is reported asynchronously.
   */
  const dispatch = (action: A): void => {
    queue.push(action);
    if (notifying) return;
    notifying = true;
    try {
      for (const queued of queue) {
        const next = reducer(state, queued);
        if (next === state) continue;
        state = next;
        for (const listener of [...listeners]) {
          try {
            listener(state);
          } catch (error) {
            queueMicrotask(() => {
              throw error;
            });
          }
        }
      }
    } finally {
      notifying = false;
      queue.length = 0;
    }
  };

  return { getState, dispatch, subscribe, isDispatching: () => notifying };
}

/**
 * Calls `onChange(next, previous, state)` whenever `select(state)` changes (by `===`) after a
 * dispatch. Returns the unsubscribe.
 */
export function watch<S, A, T>(
  store: Store<S, A>,
  select: (state: S) => T,
  onChange: (next: T, previous: T, state: S) => void,
): () => void {
  let current = select(store.getState());
  return store.subscribe((state) => {
    const next = select(state);
    if (next === current) return;
    const previous = current;
    current = next;
    onChange(next, previous, state);
  });
}

/** An observable value: a store whose only action is "replace the value". */
export interface Value<T> {
  readonly get: () => T;
  /** Same value (===) = no notification. */
  readonly set: (next: T) => void;
  readonly subscribe: (listener: (value: T) => void) => () => void;
}

/**
 * Presentation state that is not workspace state and never persisted (the shell-local panel
 * state, the open card menu): the store's contract without a reducer of its own.
 */
export function createValue<T>(initial: T): Value<T> {
  const { getState, dispatch, subscribe } = createStore((_current: T, next: T) => next, initial);
  return { get: getState, set: dispatch, subscribe };
}
