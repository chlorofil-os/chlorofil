/**
 * Svelte binding for the core store (spec 09-architecture §4): a readable that satisfies the Svelte
 * store contract (calls `run` synchronously on subscribe, returns the unsubscribe), so a component
 * reads it as `$value`. It notifies only when the selected value changes identity (core `watch`).
 * The `controller*` functions bind any headless shell controller (core `SnapshotSource`, plan
 * decisions 222, 229, 231) the same way: one generic binding, not one per controller. A store is
 * read as `$value`; `controllerState` is the runes form (`.current`, Svelte's `fromStore` over the
 * same store); `controllerStart` and `controllerWatch` return their stop for `onMount` or
 * `$effect`, which a server render does not run.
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

/** `sel` must be a memoised core selector (spec 01-model §2). */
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
 * A controller's snapshot as a Svelte store: `run` gets the snapshot at subscribe and after every
 * change; the controller is subscribed only while the store has subscribers.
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
 * A slice of a controller's snapshot as a Svelte store, notified only when the slice changes (by
 * `===`); `select` must return a primitive or a cached object.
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
 * The runes form: an object whose `current` is the snapshot, or the `select` slice of it, and is
 * reactive in a template, `$derived` or `$effect` (Svelte's `fromStore` over `controllerReadable`
 * or `controllerSelect`, subscribed while an effect reads it).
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
  /** A store whose change stops and starts the started controller again (default: none). */
  readonly restartOn?: Readable<unknown>;
}

/**
 * Starts `source` (its store watches, tools, timers) and returns the stop, which also ends the
 * `restartOn` subscription: `onMount(() => controllerStart(c))` or `$effect(() =>
 * controllerStart(c))` (the effect form restarts on the runes it reads, `restartOn` on a store's
 * change after its value at the call).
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
 * Calls `onChange(next, previous)` when `select(snapshot)` changes (by `===`), not for the slice
 * at the call, without touching reactive state: for imperative work on the page that must run
 * with the change, before Svelte renders it. Returns the unsubscribe, for `onMount` or `$effect`.
 */
export function controllerWatch<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
  onChange: (next: U, previous: U) => void,
): () => void {
  return watchSnapshot(source, select, onChange);
}
