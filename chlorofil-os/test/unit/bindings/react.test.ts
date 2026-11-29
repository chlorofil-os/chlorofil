/**
 * The React binding of the headless shell controllers (bindings/react.ts `useControllerSnapshot`
 * and `useControllerSelect`, plan decisions 222, 229) against the controllers, under decision 109's
 * rules: Node, no DOM, no test renderer. The hooks run in `react-dom/server` renders, which read
 * the snapshots and run no effects. `useControllerStart` and `useControllerWatch` are effects only,
 * so they are not covered here: they and whatever needs a client commit (a re-render on a change)
 * are the e2e suites'.
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useControllerSelect, useControllerSnapshot } from "@/bindings/react";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { createToastController, type ToastSnapshot } from "@/shell-common/toastController";
import { registerNoticeTools } from "@/shell-common/tools/noticeTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { counter, labelOf } from "./fixtures";

registerTestTypes();

/** Renders `hook(...args)` once on the server and returns what it returned. */
function render<A extends unknown[], T>(hook: (...args: A) => T, ...args: A): T {
  const seen: T[] = [];
  const Probe = () => {
    seen.push(hook(...args));
    return null;
  };
  renderToString(createElement(Probe));
  if (seen.length === 0) throw new Error("the probe did not render");
  return seen[seen.length - 1] as T;
}

describe("React controller hooks", () => {
  it("useControllerSnapshot renders the current snapshot, the same object", () => {
    const { controller, state } = counter();
    const first = controller.snapshot();
    expect(render(useControllerSnapshot, controller)).toBe(first);
    state.set({ count: 1, label: "one" });
    expect(render(useControllerSnapshot, controller)).toEqual({ count: 1, label: "one" });
  });

  it("useControllerSnapshot renders the server snapshot when one is given", () => {
    const { controller } = counter();
    const server = { count: 9, label: "server" };
    expect(render(useControllerSnapshot, controller, () => server)).toBe(server);
  });

  it("useControllerSelect renders the slice", () => {
    const { controller, state } = counter();
    expect(render(useControllerSelect, controller, labelOf)).toBe("zero");
    state.update((now) => ({ ...now, label: "changed" }));
    expect(render(useControllerSelect, controller, labelOf)).toBe("changed");
  });

  it("useControllerSelect renders a started feature controller's slice", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID]));
    registerNoticeTools(registry);
    const shell: ShellContext = {
      store,
      registry,
      layout: DEFAULT_LAYOUT_OPTIONS,
      config: shellConfigOf(),
    };
    const toasts = createToastController(shell);
    const stop = toasts.start();
    await registry.callTool("ui.notify", { level: "info", text: "One", sticky: true }, "ui");
    await registry.callTool("ui.notify", { level: "info", text: "Two", sticky: true }, "ui");
    const texts = render(useControllerSelect, toasts, (now: ToastSnapshot) =>
      now.toasts.map((toast) => toast.notice.text).join(),
    );
    expect(texts).toBe("One,Two");
    stop();
  });
});
