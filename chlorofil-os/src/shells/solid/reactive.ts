/**
 * The Solid shell's reactive reads (decision 241), on the Solid binding (decision 234): a value
 * that changes through a subscription as an accessor, tracked by Solid's effects, memos and JSX: a
 * core `Value`, the card type registry's revision and the tool list's; the workspace store and the
 * controllers' snapshots are the binding's own (`useWorkspace`, `useControllerSnapshot`,
 * `useControllerSelect`). `watch` and `watchPre` run their callback when a reactive source changes
 * (by `===`), not for its value at the call unless `immediate`, outside the effect's tracking:
 * `watch` after Solid has rendered the change, `watchPre` before. All of them must run under a
 * Solid owner (a component's setup).
 */
import { type Accessor, createComputed, createEffect, from, untrack } from "solid-js";
import { cardTypesRevision, type CommandRegistry, onCardTypesChanged, type Value } from "@/core";

/** `get()` as an accessor, read again whenever `listen`'s callback runs. */
export function accessorOf<T>(
  get: () => T,
  listen: (changed: () => void) => () => void,
): Accessor<T> {
  return from((set) => listen(() => set(() => get())), get());
}

/** A core `Value` (presentation state that is not workspace state). */
export function valueAccessor<T>(value: Value<T>): Accessor<T> {
  return accessorOf(value.get, (changed) => value.subscribe(() => changed()));
}

/** The registry's revision (card types registered or removed), for views and icons. */
export function cardTypesAccessor(): Accessor<number> {
  return accessorOf(cardTypesRevision, onCardTypesChanged);
}

/** Changes whenever a tool is registered or removed, for anything that reads the tool list. */
export function toolsAccessor(registry: CommandRegistry): Accessor<number> {
  let revision = 0;
  return accessorOf(
    () => revision,
    (changed) =>
      registry.onListChanged(() => {
        revision += 1;
        changed();
      }),
  );
}

/** The change test of `watch` and `watchPre`: true when `run` is due for `next`. */
function changeGate<T>(immediate: boolean) {
  let seen = false;
  let previous: T | undefined;
  return (next: T, run: (next: T, previous: T | undefined) => void) => {
    if (seen && next === previous) return;
    const first = !seen;
    const was = previous;
    seen = true;
    previous = next;
    if (first && !immediate) return;
    run(next, was);
  };
}

/** Whether a watch runs for the value at the call too. */
export interface WatchOptions {
  readonly immediate?: boolean;
}

/** Runs `run` after Solid has rendered a change of `source` (and once mounted with `immediate`). */
export function watch<T>(
  source: () => T,
  run: (next: T, previous: T | undefined) => void,
  { immediate = false }: WatchOptions = {},
): void {
  const gate = changeGate<T>(immediate);
  createEffect(() => {
    const next = source();
    untrack(() => {
      gate(next, run);
    });
  });
}

/** Runs `run` before Solid renders a change of `source` (and at once with `immediate`). */
export function watchPre<T>(
  source: () => T,
  run: (next: T, previous: T | undefined) => void,
  { immediate = false }: WatchOptions = {},
): void {
  const gate = changeGate<T>(immediate);
  createComputed(() => {
    const next = source();
    untrack(() => {
      gate(next, run);
    });
  });
}
