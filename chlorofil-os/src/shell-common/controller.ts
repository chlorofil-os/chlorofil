/**
 * The headless shell core's controller interface (spec 09-architecture §1.2, plan decisions 222,
 * 229): one shell feature's logic (the panel, the dock, the switcher, a dialog queue, a drag
 * session) written once, framework-free, for every shell. A controller holds the feature's
 * shell-local presentation state as an immutable snapshot, tells its subscribers when the
 * snapshot changed, and offers the feature's intents as methods; a shell renders the snapshot and
 * wires its events to the methods, nothing more.
 *
 * Contract:
 * - `snapshot()` returns the same object until the state changes, so it serves as a React
 *   `useSyncExternalStore` snapshot, a Vue `shallowRef`, a Svelte store value, a Solid signal or
 *   a Lit reactive controller's value unchanged.
 * - `subscribe(listener)` calls `listener` after every change and returns the unsubscribe.
 * - Creating a controller has no side effect: no store subscription, tool registration, timer or
 *   DOM listener. `start()` attaches them and returns the stop, and a stopped controller starts
 *   again (React StrictMode runs effects twice). `snapshot`, `subscribe` and the intent methods
 *   work before `start` and after a stop.
 * - A controller reaches the workspace only through its `ShellContext`: it reads
 *   `shell.store.getState()` (or `follow`s a selection of it) and changes workspace state only by
 *   a command-registry tool call (`callUi`), never by a dispatch (spec 07-commands). What it keeps
 *   in its snapshot is presentation state that is never persisted.
 * - No DOM in the interface. A controller that needs the page (an element to focus, a rectangle,
 *   pointer events) takes it through its own options, which the shell fills in.
 */
import type { CommandRegistry, JsonValue, LayoutOptions, ToolResult, WorkspaceState } from "@/core";
import { type StartableSource, watch, type WorkspaceStore } from "@/core";
import type { ShellConfig } from "./strings";

/** Ends what a `start`, a `subscribe` or a setup step began. */
export type Stop = () => void;

/**
 * What every controller of one mounted shell shares: the workspace store and the command registry
 * of the boot (shell-common/boot.ts), and the mount's developer options. A shell builds it once
 * per boot and options change; controllers are created from it and never reach a shell otherwise.
 */
export interface ShellContext {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  /** The developer layout option (spec 05-shell §1.2). */
  readonly layout: LayoutOptions;
  /** Wording, chrome and tile options (shell-common/strings.ts). */
  readonly config: ShellConfig;
}

/**
 * A shell feature's state `S` behind subscribe / snapshot, with its lifecycle: a core
 * `StartableSource`, what every framework binding reads.
 */
export interface Controller<S> extends StartableSource<S> {
  /** The current state; the same object while nothing changed. */
  readonly snapshot: () => S;
  /** `listener` runs after every change of the snapshot. Returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => Stop;
  /**
   * Attaches the controller (store watches, tools, timers) and returns the stop. Starting a
   * started controller attaches nothing and returns a stop that does nothing.
   */
  readonly start: () => Stop;
}

/** The state `S` of a controller type `C`. */
export type SnapshotOf<C> = C extends Controller<infer S> ? S : never;

/**
 * How a feature's controller is made: from the shell's context and the feature's own options
 * (other controllers it builds on, the shell's DOM callbacks). `C` adds the intent methods.
 */
export type ControllerFactory<C extends Controller<unknown>, O = void> = (
  shell: ShellContext,
  options: O,
) => C;

/** A controller's own handle on its state. */
export interface ControllerState<S> {
  readonly get: () => S;
  /** Replaces the snapshot and notifies; the same object (`===`) notifies nobody. */
  readonly set: (next: S) => void;
  /** `set(change(get()))`: `change` returns its argument to leave the snapshot as it is. */
  readonly update: (change: (current: S) => S) => void;
}

/**
 * What `start()` attaches, given the controller's state: returns its stops (one, several or
 * none). It runs on every start, so it brings the snapshot up to date with the store first
 * (`follow` does).
 */
export type ControllerSetup<S> = (state: ControllerState<S>) => Stop | readonly Stop[] | undefined;

/** A controller with its state handle, for the factory that adds the intent methods. */
export interface ControllerParts<S> {
  readonly controller: Controller<S>;
  readonly state: ControllerState<S>;
}

/**
 * The base every feature controller is built on: the snapshot `initial`, its subscribers, and
 * `setup` as what `start()` attaches. A listener that throws does not stop the others; its error
 * is reported asynchronously, as the store reports one (core/store.ts). The stops of a start run
 * in reverse order.
 */
export function createController<S>(initial: S, setup?: ControllerSetup<S>): ControllerParts<S> {
  let current = initial;
  let started = false;
  const listeners = new Set<() => void>();

  const set = (next: S): void => {
    if (next === current) return;
    current = next;
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  };
  const state: ControllerState<S> = {
    get: () => current,
    set,
    update: (change) => set(change(current)),
  };

  const start = (): Stop => {
    if (started) return () => undefined;
    started = true;
    const made = setup?.(state);
    const stops = typeof made === "function" ? [made] : (made ?? []);
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      started = false;
      for (const stop of [...stops].reverse()) stop();
    };
  };

  const controller: Controller<S> = {
    snapshot: state.get,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
  };
  return { controller, state };
}

/**
 * Calls `apply` with `select(state)` now and whenever it changes (by `===`) after a dispatch: how
 * a controller's setup keeps the part of its snapshot that mirrors workspace state. Returns the
 * stop.
 */
export function follow<T>(
  store: WorkspaceStore,
  select: (state: WorkspaceState) => T,
  apply: (value: T, state: WorkspaceState) => void,
): Stop {
  apply(select(store.getState()), store.getState());
  return watch(store, select, (next, _previous, state) => apply(next, state));
}

/**
 * A workspace state change from a controller: the tool `name` called as the `ui` caller (spec
 * 07-commands §2). The only way a controller changes workspace state.
 */
export function callUi(
  shell: Pick<ShellContext, "registry">,
  name: string,
  args: JsonValue = {},
): Promise<ToolResult> {
  return shell.registry.callTool(name, args, "ui");
}

/**
 * Starts `controllers` in order and returns one stop that stops them in reverse order: a shell's
 * mount starts its controllers with it and calls the stop when it unmounts.
 */
export function startControllers(controllers: readonly Controller<unknown>[]): Stop {
  const stops = controllers.map((controller) => controller.start());
  return () => {
    for (const stop of [...stops].reverse()) stop();
  };
}
