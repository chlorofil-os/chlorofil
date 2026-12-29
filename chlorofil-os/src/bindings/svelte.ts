/**
 * Svelte binding for the core store and any headless shell controller (spec 09-architecture §4).
 * The readables satisfy the Svelte store contract, so a component reads them as `$value`;
 * `controllerState` is the runes form. `controllerStart` and `controllerWatch` return their stop
 * for `onMount` or `$effect`, which a server render does not run.
 */
import { fromStore, type Readable } from "svelte/store";
import {
  type SnapshotSource,
  type StartableSource,
  watch,
  watchSnapshot,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";

/** `sel` must be a memoised core selector. */
export function workspaceReadable<T>(
  store: WorkspaceStore,
  sel: (state: WorkspaceState) => T,
): Readable<T> {
  return {
    subscribe(run) {
      run(sel(store.getState()));
      return watch(store, sel, run);
    },
  };
}

/**
 * A controller's snapshot as a Svelte store; the controller is subscribed only while the store has
 * subscribers.
 */
export function controllerReadable<S>(source: SnapshotSource<S>): Readable<S> {
  return {
    subscribe(run) {
      run(source.snapshot());
      return source.subscribe(() => run(source.snapshot()));
    },
  };
}

/**
 * Notified only when the slice changes (by `===`); `select` must return a primitive or a cached
 * object.
 */
export function controllerSelect<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
): Readable<U> {
  return {
    subscribe(run) {
      run(select(source.snapshot()));
      return watchSnapshot(source, select, (next) => run(next));
    },
  };
}

/**
 * The runes form: `current` is the snapshot, or the `select` slice of it, reactive in a template,
 * `$derived` or `$effect`, and subscribed while an effect reads it.
 */
export function controllerState<S>(source: SnapshotSource<S>): { readonly current: S };
export function controllerState<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
): { readonly current: U };
export function controllerState<S, U>(
  source: SnapshotSource<S>,
  select?: (snapshot: S) => U,
): { readonly current: S | U } {
  return fromStore<S | U>(select ? controllerSelect(source, select) : controllerReadable(source));
}

/** When `controllerStart` starts its controller again. */
export interface ControllerStartOptions {
  /** A store whose change restarts the started controller. */
  readonly restartOn?: Readable<unknown>;
}

/**
 * Starts `source` and returns the stop: `onMount(() => controllerStart(c))` or
 * `$effect(() => controllerStart(c))`. The effect form restarts on the runes it reads, `restartOn`
 * on a store's change after its value at the call.
 */
export function controllerStart(
  source: StartableSource<unknown>,
  { restartOn }: ControllerStartOptions = {},
): () => void {
  let stop: (() => void) | undefined = source.start();
  let first = true;
  const release = restartOn?.subscribe(() => {
    if (first) return;
    stop?.();
    stop = source.start();
  });
  first = false;
  return () => {
    release?.();
    stop?.();
    stop = undefined;
  };
}

/**
 * Calls `onChange` when `select(snapshot)` changes (by `===`), not for the slice at the call,
 * without touching reactive state: for imperative work on the page that must run before Svelte
 * renders the change. Returns the unsubscribe.
 */
export function controllerWatch<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
  onChange: (next: U, previous: U) => void,
): () => void {
  return watchSnapshot(source, select, onChange);
}
