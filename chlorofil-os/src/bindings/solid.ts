/**
 * Solid binding for the core store (spec 09-architecture §4): an accessor fed by `from`, whose
 * producer subscribes through core `watch` (only changed values: `from` itself does not compare)
 * and returns the unsubscribe Solid calls when the owning scope is disposed. The `useController*`
 * functions bind any headless shell controller (core `SnapshotSource`, plan decisions 222, 229,
 * 231) the same way: one generic binding, not one per controller. Each one must be called under a
 * Solid owner (a component, `createRoot`) and lets go when that owner is disposed; a read is an
 * accessor call, tracked by Solid's effects and memos.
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

/** `sel` must be a memoised core selector (spec 01-model §2). Call it under a Solid owner. */
export function useWorkspace<T>(
  store: WorkspaceStore,
  sel: (state: WorkspaceState) => T,
): Accessor<T> {
  return from((set) => watch(store, sel, (next) => set(() => next)), sel(store.getState()));
}

/** A controller's snapshot (core `SnapshotSource`) as an accessor, set on every change. */
export function useControllerSnapshot<S>(source: SnapshotSource<S>): Accessor<S> {
  return from((set) => source.subscribe(() => set(() => source.snapshot())), source.snapshot());
}

/**
 * A slice of a controller's snapshot as an accessor, set only when the slice changes (by `===`);
 * `select` must return a primitive or a cached object.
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
  /** An accessor whose change stops and starts the started controller again (default: none). */
  readonly restartOn?: Accessor<unknown>;
}

/**
 * Starts `source` (its store watches, tools, timers) in an effect and stops it when the owner is
 * disposed (a component's unmount). In a component the effect runs after the first render (a
 * server render runs none, so starts nothing); under a bare `createRoot` when the root's setup
 * returns. A change of `restartOn` stops and starts it again; `start` itself is not tracked.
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
 * Calls `onChange(next, previous)` when `select(snapshot)` changes (by `===`) while the owner
 * lives, without touching reactive state: for imperative work on the page (painting an overlay,
 * capturing an exit image) that must run with the change, before Solid updates the view. Not
 * called for the slice at the call.
 */
export function useControllerWatch<S, U>(
  source: SnapshotSource<S>,
  select: (snapshot: S) => U,
  onChange: (next: U, previous: U) => void,
): void {
  onCleanup(watchSnapshot(source, select, onChange));
}
