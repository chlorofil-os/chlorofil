/**
 * The Solid shell's reactive reads: a value that changes through a subscription as an accessor. All
 * of them must run under a Solid owner (a component's setup).
 */
import { type Accessor, createComputed, createEffect, from, untrack } from "solid-js";
import { changeGate } from "@/shell-common/changeGate";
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

/** Whether a watch runs for the value at the call too. */
interface WatchOptions {
  readonly immediate?: boolean;
}

/**
 * Runs `run` after Solid has rendered a change of `source` (by `===`), and once mounted with
 * `immediate`; what `run` reads is not tracked.
 */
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

/** As `watch`, but before Solid renders the change, and at once with `immediate`. */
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
