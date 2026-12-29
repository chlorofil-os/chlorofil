/**
 * Lit binding for the core store and any headless shell controller (spec 09-architecture §4). Each
 * class is a Lit reactive controller added to its host at construction, attached while the host is
 * connected and released when it disconnects.
 */
import type { ReactiveController, ReactiveControllerHost } from "lit";
import {
  type SnapshotSource,
  type StartableSource,
  watchSnapshot,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";

/**
 * A slice of a controller's snapshot as `value` (the whole snapshot without `select`): a host
 * update is requested only when the slice changes (by `===`), also for a change while the host was
 * disconnected, when it connects again. `select` must return a primitive or a cached object.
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

/** The same over the store: `sel` must be a memoised core selector. */
export class WorkspaceController<T> extends ControllerState<WorkspaceState, T> {
  constructor(
    host: ReactiveControllerHost,
    { getState, subscribe }: WorkspaceStore,
    sel: (state: WorkspaceState) => T,
  ) {
    super(host, { snapshot: getState, subscribe }, sel);
  }
}

/** When `ControllerStart` starts its controller again. */
export interface ControllerStartOptions {
  /**
   * Read after every host update; a change of its value (by `===`) restarts the started controller.
   */
  readonly restartOn?: () => unknown;
}

/**
 * Starts `source` after the host's first update once connected, so a server render, which runs no
 * update hook, starts nothing; stops it when the host disconnects. Connecting again requests an
 * update that starts it again.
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
 * Calls `onChange` when `select(snapshot)` changes (by `===`) while the host is connected, without
 * requesting an update: for imperative work on the page (painting an overlay, capturing an exit
 * image) that must run before the host renders. Not called for the slice at connection, nor for a
 * change while disconnected.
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
