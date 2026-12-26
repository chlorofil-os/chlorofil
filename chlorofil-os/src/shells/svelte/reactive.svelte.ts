/**
 * The Svelte shell's reactive reads (decision 222), on the Svelte binding (decision 233):
 * a value that changes through a subscription as an object whose `current` is reactive in a
 * template, `$derived` or `$effect` (Svelte's `fromStore` over the store contract): the workspace
 * store through a memoised selector, a core `Value`, the card type registry's revision and the
 * tool list's; and `watch` / `watchPre`, which run their callback when a reactive source changes
 * (by `===`), not for its value at the call unless `immediate`, outside the effect's tracking:
 * `watch` after Svelte has rendered the change, `watchPre` before. They must run while a component
 * initialises.
 */
import { untrack } from "svelte";
import { fromStore } from "svelte/store";
import {
  cardTypesRevision,
  type CommandRegistry,
  onCardTypesChanged,
  type Value,
  type WorkspacesState,
  type WorkspacesStore,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";
import { workspaceReadable } from "@/bindings/svelte";

/** A reactive value: `current` is read in a template, `$derived` or `$effect`. */
export interface Current<T> {
  readonly current: T;
}

/** `get()` as a reactive value, read again whenever `listen`'s callback runs. */
export function currentOf<T>(
  get: () => T,
  listen: (changed: () => void) => () => void,
): Current<T> {
  return fromStore({
    subscribe(run) {
      run(get());
      return listen(() => run(get()));
    },
  });
}

/** `sel` of the workspace store; `sel` must be a memoised core selector (spec 01-model §2). */
export function workspaceCurrent<T>(
  store: WorkspaceStore,
  sel: (state: WorkspaceState) => T,
): Current<T> {
  return fromStore(workspaceReadable(store, sel));
}

/** The workspaces root state (directory, tenants, user); null without a workspace directory. */
export function workspacesCurrent(
  root: WorkspacesStore | undefined,
): Current<WorkspacesState | null> {
  return root
    ? currentOf(
        () => root.getState(),
        (changed) => root.subscribe(changed),
      )
    : { current: null };
}

/** A core `Value` (presentation state that is not workspace state). */
export function valueCurrent<T>(value: Value<T>): Current<T> {
  return currentOf(value.get, (changed) => value.subscribe(() => changed()));
}

/** The registry's revision (card types registered or removed), for views and icons. */
export function cardTypesCurrent(): Current<number> {
  return currentOf(cardTypesRevision, onCardTypesChanged);
}

/** Changes whenever a tool is registered or removed, for anything that reads the tool list. */
export function toolsCurrent(registry: CommandRegistry): Current<number> {
  let revision = 0;
  return currentOf(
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

/** Runs `run` after Svelte has rendered a change of `source` (and at once with `immediate`). */
export function watch<T>(
  source: () => T,
  run: (next: T, previous: T | undefined) => void,
  { immediate = false }: { immediate?: boolean } = {},
): void {
  const gate = changeGate<T>(immediate);
  $effect(() => {
    const next = source();
    untrack(() => gate(next, run));
  });
}

/** Runs `run` before Svelte renders a change of `source` (and at once with `immediate`). */
export function watchPre<T>(
  source: () => T,
  run: (next: T, previous: T | undefined) => void,
  { immediate = false }: { immediate?: boolean } = {},
): void {
  const gate = changeGate<T>(immediate);
  $effect.pre(() => {
    const next = source();
    untrack(() => gate(next, run));
  });
}
