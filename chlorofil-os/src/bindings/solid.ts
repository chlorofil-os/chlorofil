/**
 * Solid binding for the core store and any headless shell controller (spec 09-architecture §4).
 * Each function must be called under a Solid owner (a component, `createRoot`) and lets go when
 * that owner is disposed. Core `watch` feeds `from` changed values only, since `from` itself does
 * not compare.
 */
import { type Accessor, createEffect, from, on, onCleanup } from "solid-js";
import {
  type SnapshotSource,
  type StartableSource,
  watch,
  watchSnapshot,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";

/** `sel` must be a memoised core selector. */
export function useWorkspace<T>(
  store: WorkspaceStore,
  sel: (state: WorkspaceState) => T,
): Accessor<T> {
  return from((set) => watch(store, sel, (next) => set(() => next)), sel(store.getState()));
}

/** A controller's snapshot as an accessor, set on every change. */
export function useControllerSnapshot<S>(source: SnapshotSource<S>): Accessor<S> {
  return from((set) => source.subscribe(() => set(() => source.snapshot())), source.snapshot());
}

/**
 * Set only when the slice changes (by `===`); `select` must return a primitive or a cached object.
 */
export function useControllerSelect<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
): Accessor<U> {
  return from(
    (set) => watchSnapshot(source, select, (next) => set(() => next)),
    select(source.snapshot()),
  );
}

/** When `useControllerStart` starts its controller again. */
export interface ControllerStartOptions {
  /** An accessor whose change restarts the started controller. */
  readonly restartOn?: Accessor<unknown>;
}

/**
 * Starts `source` in an effect and stops it when the owner is disposed. In a component the effect
 * runs after the first render (a server render runs none, so starts nothing); under a bare
 * `createRoot` when the root's setup returns. `start` itself is not tracked.
 */
export function useControllerStart(
  source: StartableSource<unknown>,
  { restartOn }: ControllerStartOptions = {},
): void {
  createEffect(
    on(restartOn ?? (() => undefined), () => {
      onCleanup(source.start());
    }),
  );
}

/**
 * Calls `onChange` when `select(snapshot)` changes (by `===`) while the owner lives, without
 * touching reactive state: for imperative work on the page (painting an overlay, capturing an exit
 * image) that must run before Solid updates the view. Not called for the slice at the call.
 */
export function useControllerWatch<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
  onChange: (next: U, previous: U) => void,
): void {
  onCleanup(watchSnapshot(source, select, onChange));
}
