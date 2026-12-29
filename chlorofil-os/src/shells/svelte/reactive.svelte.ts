/**
 * The Svelte shell's reactive reads: a value that changes through a subscription as an object whose
 * `current` is reactive in a template, `$derived` or `$effect`. All of them must run while a
 * component initialises.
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
import { changeGate } from "@/shell-common/changeGate";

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

/**
 * Runs `run` after Svelte has rendered a change of `source` (by `===`), and at once with
 * `immediate`; what `run` reads is not tracked.
 */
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

/** As `watch`, but before Svelte renders the change. */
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
