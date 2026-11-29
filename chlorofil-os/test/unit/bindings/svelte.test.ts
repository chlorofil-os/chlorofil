/**
 * The Svelte binding of the headless shell controllers (bindings/svelte.ts `controller*`, plan
 * decisions 222, 229, 231) against the controllers, under decision 109's rules: Node, no DOM, no
 * test dependency. The stores are driven through the Svelte store contract (`subscribe`, and
 * `get` from `svelte/store`); `controllerState` is read outside an effect, where
 * Svelte's `fromStore` reads the store at each access. A compiled component (`onMount`, `$effect`)
 * is not covered: `.svelte` files need the compiler plugin the Vitest config does not load.
 */
import { get, writable } from "svelte/store";
import { describe, expect, it } from "vitest";
import {
  controllerReadable,
  controllerSelect,
  controllerStart,
  controllerState,
  controllerWatch,
} from "@/bindings/svelte";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { createToastController, type ToastSnapshot } from "@/shell-common/toastController";
import { registerNoticeTools } from "@/shell-common/tools/noticeTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { counter, labelOf } from "./fixtures";

registerTestTypes();

describe("Svelte controller stores", () => {
  it("controllerReadable runs at subscribe and on every change, until unsubscribed", () => {
    const { controller, state } = counter();
    const seen: unknown[] = [];
    const unsubscribe = controllerReadable(controller).subscribe((now) => seen.push(now));
    expect(seen).toEqual([controller.snapshot()]);
    state.set({ count: 1, label: "one" });
    expect(seen[1]).toBe(controller.snapshot());
    unsubscribe();
    state.set({ count: 2, label: "two" });
    expect(seen).toHaveLength(2);
  });

  it("controllerReadable reads the current snapshot through get", () => {
    const { controller, state } = counter();
    const store = controllerReadable(controller);
    state.set({ count: 7, label: "seven" });
    expect(get(store)).toBe(controller.snapshot());
  });

  it("controllerSelect notifies only when the slice changes", () => {
    const { controller, state } = counter();
    const seen: string[] = [];
    const unsubscribe = controllerSelect(controller, labelOf).subscribe((label) =>
      seen.push(label),
    );
    state.update((now) => ({ ...now, count: 5 }));
    state.update((now) => ({ ...now, label: "changed" }));
    unsubscribe();
    state.update((now) => ({ ...now, label: "after" }));
    expect(seen).toEqual(["zero", "changed"]);
  });

  it("controllerState.current follows the snapshot or its slice", () => {
    const { controller, state } = counter();
    const whole = controllerState(controller);
    const label = controllerState(controller, labelOf);
    expect(whole.current).toBe(controller.snapshot());
    expect(label.current).toBe("zero");
    state.set({ count: 1, label: "one" });
    expect(whole.current).toBe(controller.snapshot());
    expect(label.current).toBe("one");
  });
});

describe("Svelte controller lifecycle", () => {
  it("controllerStart starts at once and its stop stops", () => {
    const { controller, started } = counter();
    const stop = controllerStart(controller);
    expect(started()).toEqual({ starts: 1, stops: 0 });
    stop();
    expect(started()).toEqual({ starts: 1, stops: 1 });
  });

  it("controllerStart restarts on a restartOn change, not on its value at the call", () => {
    const { controller, started } = counter();
    const key = writable(0);
    const stop = controllerStart(controller, { restartOn: key });
    expect(started()).toEqual({ starts: 1, stops: 0 });
    key.set(1);
    expect(started()).toEqual({ starts: 2, stops: 1 });
    stop();
    key.set(2);
    expect(started()).toEqual({ starts: 2, stops: 2 });
  });

  it("controllerWatch reports slice changes, not the slice at the call", () => {
    const { controller, state } = counter();
    const changes: [number, number][] = [];
    const stop = controllerWatch(
      controller,
      (now) => now.count,
      (next, previous) => changes.push([next, previous]),
    );
    state.update((now) => ({ ...now, label: "same count" }));
    state.update((now) => ({ ...now, count: 3 }));
    stop();
    state.update((now) => ({ ...now, count: 4 }));
    expect(changes).toEqual([[3, 0]]);
  });

  it("a feature controller's slice reaches a store subscriber", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID]));
    registerNoticeTools(registry);
    const shell: ShellContext = {
      store,
      registry,
      layout: DEFAULT_LAYOUT_OPTIONS,
      config: shellConfigOf(),
    };
    const toasts = createToastController(shell);
    const stop = controllerStart(toasts);
    const texts: string[] = [];
    const unsubscribe = controllerSelect(toasts, (now: ToastSnapshot) =>
      now.toasts.map((toast) => toast.notice.text).join(),
    ).subscribe((text) => texts.push(text));
    await registry.callTool("ui.notify", { level: "info", text: "One", sticky: true }, "ui");
    await registry.callTool("ui.notify", { level: "info", text: "Two", sticky: true }, "ui");
    expect(texts).toEqual(["", "One", "One,Two"]);
    unsubscribe();
    stop();
    await registry.callTool("ui.notify", { level: "info", text: "Three", sticky: true }, "ui");
    expect(texts).toHaveLength(3);
  });
});
