/**
 * Vue 3 binding for the core store (spec 09-architecture §4), for a Vue host app or shell: a
 * `shallowRef` kept in step with `sel` (core `watch`: only changed values) and unsubscribed when
 * the calling effect scope (a component's `setup`) is disposed. Card views do not use it; they get
 * `ctx` (spec 03-views §1 rule 9). The `useController*` composables bind any headless shell
 * controller (core `SnapshotSource`, plan decisions 222, 229, 231) the same way: one generic
 * binding, not one per controller. Each one must be called inside an effect scope and lets go when
 * that scope is disposed.
 */
import {
  getCurrentInstance,
  onMounted,
  onScopeDispose,
  type ShallowRef,
  shallowRef,
  watch as watchSource,
  type WatchSource,
} from "vue";
import {
  type SnapshotSource,
  type StartableSource,
  watch,
  watchSnapshot,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";

/** `sel` must be a memoised core selector (spec 01-model §2). Call it inside an effect scope. */
export function useWorkspace<T>(
  store: WorkspaceStore,
  sel: (state: WorkspaceState) => T,
): Readonly<ShallowRef<T>> {
  const value = shallowRef(sel(store.getState())) as ShallowRef<T>;
  onScopeDispose(
    watch(store, sel, (next) => {
      value.value = next;
    }),
  );
  return value;
}

/** A controller's snapshot (core `SnapshotSource`) as a `shallowRef`, set on every change. */
export function useControllerSnapshot<S>(source: SnapshotSource<S>): Readonly<ShallowRef<S>> {
  const value = shallowRef(source.snapshot()) as ShallowRef<S>;
  onScopeDispose(
    source.subscribe(() => {
      value.value = source.snapshot();
    }),
  );
  return value;
}

/**
 * A slice of a controller's snapshot as a `shallowRef`, set only when the slice changes (by
 * `===`); `select` must return a primitive or a cached object.
 */
export function useControllerSelect<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
): Readonly<ShallowRef<U>> {
  const value = shallowRef(select(source.snapshot())) as ShallowRef<U>;
  onScopeDispose(
    watchSnapshot(source, select, (next) => {
      value.value = next;
    }),
  );
  return value;
}

/** When `useControllerStart` starts its controller again. */
export interface ControllerStartOptions {
  /** A ref or getter whose change stops and starts the started controller again (default: none). */
  readonly restartOn?: WatchSource<unknown>;
}

/**
 * Starts `source` (its store watches, tools, timers) and stops it when the calling scope is
 * disposed (a component's unmount). In a component's `setup` it starts on mount, so a server
 * render starts nothing; in a bare effect scope at once. A change of `restartOn` while it runs
 * stops and starts it again, before the component's next render.
 */
export function useControllerStart(
  source: StartableSource<unknown>,
  { restartOn }: ControllerStartOptions = {},
): void {
  let stop: (() => void) | undefined;
  const begin = () => {
    stop?.();
    stop = source.start();
  };
  if (getCurrentInstance()) onMounted(begin);
  else begin();
  if (restartOn !== undefined) {
    watchSource(restartOn, () => {
      if (stop) begin();
    });
  }
  onScopeDispose(() => {
    stop?.();
    stop = undefined;
  });
}

/**
 * Calls `onChange(next, previous)` when `select(snapshot)` changes (by `===`) while the calling
 * scope lives, without touching reactive state: for imperative work on the page (painting an
 * overlay, capturing an exit image) that must run with the change, before Vue renders it. Not
 * called for the slice at the call.
 */
export function useControllerWatch<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
  onChange: (next: U, previous: U) => void,
): void {
  onScopeDispose(watchSnapshot(source, select, onChange));
}
