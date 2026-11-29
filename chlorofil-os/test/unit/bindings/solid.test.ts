/**
 * The Solid binding of the headless shell controllers (bindings/solid.ts `useController*`, plan
 * decisions 222, 229, 231) against the controllers, under decision 109's rules: Node, no DOM, no
 * test dependency. Solid's browser build (the Vitest alias of plan decision 234) runs under
 * `createRoot` owners; `createRenderEffect` stands in for a compiled JSX binding, so a re-render is
 * a re-run of it. A compiled `.tsx` component is not covered: JSX needs the Solid compiler plugin
 * the Vitest config does not load.
 */
import { createRenderEffect, createRoot, createSignal } from "solid-js";
import { describe, expect, it } from "vitest";
import {
  useControllerSelect,
  useControllerSnapshot,
  useControllerStart,
  useControllerWatch,
} from "@/bindings/solid";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { createToastController, type ToastSnapshot } from "@/shell-common/toastController";
import { registerNoticeTools } from "@/shell-common/tools/noticeTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { counter, labelOf } from "./fixtures";

registerTestTypes();

describe("Solid controller accessors", () => {
  it("useControllerSnapshot follows every change until its owner is disposed", () => {
    const { controller, state } = counter();
    const seen: unknown[] = [];
    const dispose = createRoot((disposeRoot) => {
      const snapshot = useControllerSnapshot(controller);
      createRenderEffect(() => seen.push(snapshot()));
      return disposeRoot;
    });
    expect(seen).toEqual([controller.snapshot()]);
    state.set({ count: 1, label: "one" });
    expect(seen[1]).toBe(controller.snapshot());
    dispose();
    state.set({ count: 2, label: "two" });
    expect(seen).toHaveLength(2);
  });

  it("useControllerSelect re-runs a reader only when the slice changes", () => {
    const { controller, state } = counter();
    const seen: string[] = [];
    const dispose = createRoot((disposeRoot) => {
      const label = useControllerSelect(controller, labelOf);
      createRenderEffect(() => seen.push(label()));
      return disposeRoot;
    });
    state.update((now) => ({ ...now, count: 5 }));
    state.update((now) => ({ ...now, label: "changed" }));
    dispose();
    state.update((now) => ({ ...now, label: "after" }));
    expect(seen).toEqual(["zero", "changed"]);
  });
});

describe("Solid controller lifecycle", () => {
  it("useControllerStart starts after the owner's setup and stops on dispose", () => {
    const { controller, started } = counter();
    let duringSetup: unknown;
    const dispose = createRoot((disposeRoot) => {
      useControllerStart(controller);
      duringSetup = started();
      return disposeRoot;
    });
    expect(duringSetup).toEqual({ starts: 0, stops: 0 });
    expect(started()).toEqual({ starts: 1, stops: 0 });
    dispose();
    expect(started()).toEqual({ starts: 1, stops: 1 });
  });

  it("useControllerStart restarts on a restartOn change, not on its value at the call", () => {
    const { controller, started } = counter();
    const [key, setKey] = createSignal(0);
    const dispose = createRoot((disposeRoot) => {
      useControllerStart(controller, { restartOn: key });
      return disposeRoot;
    });
    expect(started()).toEqual({ starts: 1, stops: 0 });
    setKey(1);
    expect(started()).toEqual({ starts: 2, stops: 1 });
    dispose();
    setKey(2);
    expect(started()).toEqual({ starts: 2, stops: 2 });
  });

  it("useControllerWatch reports slice changes while its owner lives, not the slice at the call", () => {
    const { controller, state } = counter();
    const changes: [number, number][] = [];
    const dispose = createRoot((disposeRoot) => {
      useControllerWatch(
        controller,
        (now) => now.count,
        (next, previous) => changes.push([next, previous]),
      );
      return disposeRoot;
    });
    state.update((now) => ({ ...now, label: "same count" }));
    state.update((now) => ({ ...now, count: 3 }));
    dispose();
    state.update((now) => ({ ...now, count: 4 }));
    expect(changes).toEqual([[3, 0]]);
  });

  it("a feature controller's slice reaches a Solid reader", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID]));
    registerNoticeTools(registry);
    const shell: ShellContext = {
      store,
      registry,
      layout: DEFAULT_LAYOUT_OPTIONS,
      config: shellConfigOf(),
    };
    const toasts = createToastController(shell);
    const texts: string[] = [];
    const dispose = createRoot((disposeRoot) => {
      useControllerStart(toasts);
      const text = useControllerSelect(toasts, (now: ToastSnapshot) =>
        now.toasts.map((toast) => toast.notice.text).join(),
      );
      createRenderEffect(() => texts.push(text()));
      return disposeRoot;
    });
    await registry.callTool("ui.notify", { level: "info", text: "One", sticky: true }, "ui");
    await registry.callTool("ui.notify", { level: "info", text: "Two", sticky: true }, "ui");
    expect(texts).toEqual(["", "One", "One,Two"]);
    dispose();
    await registry.callTool("ui.notify", { level: "info", text: "Three", sticky: true }, "ui");
    expect(texts).toHaveLength(3);
  });
});
