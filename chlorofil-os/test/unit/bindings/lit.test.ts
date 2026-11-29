/**
 * The Lit binding of the headless shell controllers (bindings/lit.ts `Controller*`, plan decisions
 * 222, 229, 231) against the controllers, under decision 109's rules: Node, no DOM, no test
 * dependency. The host is a plain `ReactiveControllerHost` that calls the controller hooks the way
 * `ReactiveElement` does (`hostConnected` on connect and on an add while connected, `hostUpdated`
 * after an update it runs for a pending `requestUpdate`). A real `LitElement` host is not covered:
 * it is a custom element and needs a DOM the Vitest config does not have.
 */
import type { ReactiveController, ReactiveControllerHost } from "lit";
import { describe, expect, it } from "vitest";
import { ControllerStart, ControllerState, ControllerWatch } from "@/bindings/lit";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { createToastController, type ToastSnapshot } from "@/shell-common/toastController";
import { registerNoticeTools } from "@/shell-common/tools/noticeTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { counter, labelOf } from "./fixtures";

registerTestTypes();

/** A reactive controller host with the `ReactiveElement` call order, driven by hand. */
class TestHost implements ReactiveControllerHost {
  readonly controllers = new Set<ReactiveController>();
  readonly updateComplete = Promise.resolve(true);
  connected = false;
  requests = 0;
  updates = 0;
  private pending = false;

  addController(controller: ReactiveController): void {
    this.controllers.add(controller);
    if (this.connected) controller.hostConnected?.();
  }

  removeController(controller: ReactiveController): void {
    this.controllers.delete(controller);
  }

  requestUpdate(): void {
    this.requests += 1;
    this.pending = true;
  }

  connect(): void {
    this.connected = true;
    for (const controller of this.controllers) controller.hostConnected?.();
  }

  disconnect(): void {
    this.connected = false;
    for (const controller of this.controllers) controller.hostDisconnected?.();
  }

  /** Runs the pending update, as Lit's microtask would; a no-op without one. */
  flush(): void {
    if (!this.pending) return;
    this.pending = false;
    this.updates += 1;
    for (const controller of this.controllers) controller.hostUpdate?.();
    for (const controller of this.controllers) controller.hostUpdated?.();
  }
}

describe("Lit controller state", () => {
  it("ControllerState without select follows every change while connected", () => {
    const { controller, state } = counter();
    const host = new TestHost();
    const bound = new ControllerState(host, controller);
    expect(host.controllers.has(bound)).toBe(true);
    expect(bound.value).toBe(controller.snapshot());
    host.connect();
    expect(host.requests).toBe(0);
    state.set({ count: 1, label: "one" });
    expect(bound.value).toBe(controller.snapshot());
    expect(host.requests).toBe(1);
  });

  it("ControllerState with select requests an update only when the slice changes", () => {
    const { controller, state } = counter();
    const host = new TestHost();
    host.connect();
    const bound = new ControllerState(host, controller, labelOf);
    state.update((now) => ({ ...now, count: 5 }));
    expect(host.requests).toBe(0);
    state.update((now) => ({ ...now, label: "changed" }));
    expect(bound.value).toBe("changed");
    expect(host.requests).toBe(1);
  });

  it("ControllerState lets go on disconnect and takes a missed change on reconnect", () => {
    const { controller, state } = counter();
    const host = new TestHost();
    const bound = new ControllerState(host, controller, labelOf);
    host.connect();
    host.disconnect();
    state.update((now) => ({ ...now, label: "missed" }));
    expect(bound.value).toBe("zero");
    expect(host.requests).toBe(0);
    host.connect();
    expect(bound.value).toBe("missed");
    expect(host.requests).toBe(1);
    host.disconnect();
    state.update((now) => ({ ...now, label: "late" }));
    expect(host.requests).toBe(1);
  });
});

describe("Lit controller lifecycle", () => {
  it("ControllerStart starts after the first update and stops on disconnect", () => {
    const { controller, started } = counter();
    const host = new TestHost();
    new ControllerStart(host, controller);
    expect(started()).toEqual({ starts: 0, stops: 0 });
    host.connect();
    expect(started()).toEqual({ starts: 0, stops: 0 });
    host.flush();
    expect(started()).toEqual({ starts: 1, stops: 0 });
    host.requestUpdate();
    host.flush();
    expect(started()).toEqual({ starts: 1, stops: 0 });
    host.disconnect();
    expect(started()).toEqual({ starts: 1, stops: 1 });
    host.connect();
    host.flush();
    expect(started()).toEqual({ starts: 2, stops: 1 });
  });

  it("ControllerStart restarts when restartOn changes after an update", () => {
    const { controller, started } = counter();
    const host = new TestHost();
    let key = 0;
    new ControllerStart(host, controller, { restartOn: () => key });
    host.connect();
    host.flush();
    expect(started()).toEqual({ starts: 1, stops: 0 });
    key = 1;
    host.requestUpdate();
    host.flush();
    expect(started()).toEqual({ starts: 2, stops: 1 });
    host.disconnect();
    expect(started()).toEqual({ starts: 2, stops: 2 });
  });

  it("ControllerWatch reports slice changes while connected, without an update", () => {
    const { controller, state } = counter();
    const host = new TestHost();
    const changes: [number, number][] = [];
    new ControllerWatch(
      host,
      controller,
      (now) => now.count,
      (next, previous) => changes.push([next, previous]),
    );
    state.update((now) => ({ ...now, count: 1 }));
    host.connect();
    state.update((now) => ({ ...now, label: "same count" }));
    state.update((now) => ({ ...now, count: 3 }));
    host.disconnect();
    state.update((now) => ({ ...now, count: 4 }));
    expect(changes).toEqual([[3, 1]]);
    expect(host.requests).toBe(0);
  });

  it("a feature controller's slice reaches a Lit host", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID]));
    registerNoticeTools(registry);
    const shell: ShellContext = {
      store,
      registry,
      layout: DEFAULT_LAYOUT_OPTIONS,
      config: shellConfigOf(),
    };
    const toasts = createToastController(shell);
    const host = new TestHost();
    new ControllerStart(host, toasts);
    const text = new ControllerState(host, toasts, (now: ToastSnapshot) =>
      now.toasts.map((toast) => toast.notice.text).join(),
    );
    host.connect();
    host.flush();
    await registry.callTool("ui.notify", { level: "info", text: "One", sticky: true }, "ui");
    await registry.callTool("ui.notify", { level: "info", text: "Two", sticky: true }, "ui");
    expect(text.value).toBe("One,Two");
    host.disconnect();
    await registry.callTool("ui.notify", { level: "info", text: "Three", sticky: true }, "ui");
    expect(text.value).toBe("One,Two");
  });
});
