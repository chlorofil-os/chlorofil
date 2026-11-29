/**
 * Lit binding for the core store (spec 09-architecture §4): a reactive controller that subscribes
 * while its host element is connected (core `watch`) and requests a host update when the selected
 * value changes identity, including a change while it was disconnected. The `Controller*` classes
 * bind any headless shell controller (core `SnapshotSource`, plan decisions 222, 229, 231) the same
 * way: one generic binding, not one per controller. Each one is a Lit reactive controller added to
 * its host at construction, attached while the host is connected and released when it disconnects.
 */
import type { ReactiveController, ReactiveControllerHost } from "lit";
import {
  type SnapshotSource,
  type StartableSource,
  watch,
  watchSnapshot,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";

/**
 * `sel` must be a memoised core selector (spec 01-model §2); `value` is current while connected.
 */
export class WorkspaceController<T> implements ReactiveController {
  value: T;
  private readonly host: ReactiveControllerHost;
  private readonly store: WorkspaceStore;
  private readonly sel: (state: WorkspaceState) => T;
  private off: (() => void) | undefined;

  constructor(
    host: ReactiveControllerHost,
    store: WorkspaceStore,
    sel: (state: WorkspaceState) => T,
  ) {
    this.host = host;
    this.store = store;
    this.sel = sel;
    this.value = sel(store.getState());
    host.addController(this);
  }

  hostConnected(): void {
    this.refresh(this.sel(this.store.getState()));
    this.off = watch(this.store, this.sel, (next) => this.refresh(next));
  }

  hostDisconnected(): void {
    this.off?.();
    this.off = undefined;
  }

  private refresh(next: T): void {
    if (next === this.value) return;
    this.value = next;
    this.host.requestUpdate();
  }
}

/**
 * A slice of a controller's snapshot as `value` (the whole snapshot without `select`): a host
 * update is requested only when the slice changes (by `===`), including a change while the host
 * was disconnected, taken when it connects again. `select` must return a primitive or a cached
 * object.
 */
export class ControllerState<S, U = S> implements ReactiveController {
  value: U;
  private readonly host: ReactiveControllerHost;
  private readonly source: SnapshotSource<S>;
  private readonly select: (snapshot: S) => U;
  private off: (() => void) | undefined;

  constructor(
    host: ReactiveControllerHost,
    source: SnapshotSource<S>,
    select?: (snapshot: S) => U,
  ) {
    this.host = host;
    this.source = source;
    this.select = select ?? ((snapshot: S) => snapshot as unknown as U);
    this.value = this.select(source.snapshot());
    host.addController(this);
  }

  hostConnected(): void {
    this.refresh(this.select(this.source.snapshot()));
    this.off = watchSnapshot(this.source, this.select, (next) => this.refresh(next));
  }

  hostDisconnected(): void {
    this.off?.();
    this.off = undefined;
  }

  private refresh(next: U): void {
    if (next === this.value) return;
    this.value = next;
    this.host.requestUpdate();
  }
}

/** When `ControllerStart` starts its controller again. */
export interface ControllerStartOptions {
  /**
   * Read after every host update; a change of its value (by `===`) stops and starts the started
   * controller again (default: none).
   */
  readonly restartOn?: () => unknown;
}

/**
 * Starts `source` (its store watches, tools, timers) after the host's first update once connected,
 * so after its first render (a server render runs no update hook, so starts nothing), and stops it
 * when the host disconnects; connecting again requests an update that starts it again. A change of
 * `restartOn` seen after an update stops and starts it again.
 */
export class ControllerStart implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private readonly source: StartableSource<unknown>;
  private readonly restartOn: () => unknown;
  private stop: (() => void) | undefined;
  private key: unknown;
  private connected = false;

  constructor(
    host: ReactiveControllerHost,
    source: StartableSource<unknown>,
    { restartOn }: ControllerStartOptions = {},
  ) {
    this.host = host;
    this.source = source;
    this.restartOn = restartOn ?? (() => undefined);
    host.addController(this);
  }

  hostConnected(): void {
    this.connected = true;
    this.host.requestUpdate();
  }

  hostUpdated(): void {
    if (!this.connected) return;
    const key = this.restartOn();
    if (this.stop && key === this.key) return;
    this.halt();
    this.key = key;
    this.stop = this.source.start();
  }

  hostDisconnected(): void {
    this.connected = false;
    this.halt();
  }

  private halt(): void {
    this.stop?.();
    this.stop = undefined;
  }
}

/**
 * Calls `onChange(next, previous)` when `select(snapshot)` changes (by `===`) while the host is
 * connected, without requesting an update: for imperative work on the page (painting an overlay,
 * capturing an exit image) that must run with the change, before the host renders. Not called for
 * the slice at connection, nor for a change while disconnected.
 */
export class ControllerWatch<S, U> implements ReactiveController {
  private readonly source: SnapshotSource<S>;
  private readonly select: (snapshot: S) => U;
  private readonly onChange: (next: U, previous: U) => void;
  private off: (() => void) | undefined;

  constructor(
    host: ReactiveControllerHost,
    source: SnapshotSource<S>,
    select: (snapshot: S) => U,
    onChange: (next: U, previous: U) => void,
  ) {
    this.source = source;
    this.select = select;
    this.onChange = onChange;
    host.addController(this);
  }

  hostConnected(): void {
    this.off = watchSnapshot(this.source, this.select, this.onChange);
  }

  hostDisconnected(): void {
    this.off?.();
    this.off = undefined;
  }
}
