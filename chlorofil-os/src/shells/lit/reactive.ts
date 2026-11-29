/**
 * The Lit shell's reactive reads besides the Lit binding's (`WorkspaceController`,
 * `ControllerState`, `ControllerStart`): `CardTypesRevision`, a reactive controller that requests
 * its host's update whenever card types are registered or removed (views, icons and summaries read
 * the registry), and `Attachments`, stable `ref` callbacks per key that attach imperative behaviour
 * (a tile's resize session) to the element a keyed template renders and stop it when the element
 * goes, so a re-render never re-attaches (Lit's `ref` detaches on a disconnect and attaches again
 * on a reconnect); and `Listen`, a host update on any subscription's change (the tool
 * list, a core `Value`, the watches, the workspace directory).
 */
import type { ReactiveController, ReactiveControllerHost } from "lit";
import { cardTypesRevision, type CommandRegistry, onCardTypesChanged } from "@/core";

/** Requests a host update on a card type registry change while the host is connected. */
export class CardTypesRevision implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private off: (() => void) | undefined;
  private seen = cardTypesRevision();

  constructor(host: ReactiveControllerHost) {
    this.host = host;
    host.addController(this);
  }

  hostConnected(): void {
    if (this.off) return;
    if (this.seen !== cardTypesRevision()) {
      this.seen = cardTypesRevision();
      this.host.requestUpdate();
    }
    this.off = onCardTypesChanged(() => {
      this.seen = cardTypesRevision();
      this.host.requestUpdate();
    });
  }

  hostDisconnected(): void {
    this.off?.();
    this.off = undefined;
  }
}

/** One key's attachment: its ref callback, the element it is attached to and the stop. */
interface Slot {
  readonly callback: (el: Element | undefined) => void;
  el: Element | undefined;
  stop: (() => void) | undefined;
}

/** Stable `ref` callbacks by key, each running `attach` on the element it gets until it goes. */
export class Attachments {
  private readonly slots = new Map<string, Slot>();

  /** The ref callback of `key`: the same function for the same key while the host lives. */
  ref(key: string, attach: (el: HTMLElement) => () => void): (el: Element | undefined) => void {
    const known = this.slots.get(key);
    if (known) return known.callback;
    const slot: Slot = {
      el: undefined,
      stop: undefined,
      callback: (el) => {
        if (el === slot.el) return;
        slot.stop?.();
        slot.stop = undefined;
        slot.el = el;
        if (el instanceof HTMLElement) slot.stop = attach(el);
      },
    };
    this.slots.set(key, slot);
    return slot.callback;
  }
}

/**
 * Requests a host update whenever `listen`'s callback runs, subscribed while the host is connected.
 */
export class Listen implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private readonly listen: (changed: () => void) => () => void;
  private off: (() => void) | undefined;

  constructor(host: ReactiveControllerHost, listen: (changed: () => void) => () => void) {
    this.host = host;
    this.listen = listen;
    host.addController(this);
  }

  hostConnected(): void {
    if (this.off) return;
    this.off = this.listen(() => {
      this.host.requestUpdate();
    });
  }

  hostDisconnected(): void {
    this.off?.();
    this.off = undefined;
  }
}

/**
 * Requests a host update whenever a tool is registered or removed (anything reading the tool list).
 */
export function toolsListen(host: ReactiveControllerHost, registry: CommandRegistry): Listen {
  return new Listen(host, (changed) => registry.onListChanged(changed));
}
