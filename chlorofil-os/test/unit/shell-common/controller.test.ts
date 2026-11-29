/**
 * The controller interface of the headless shell core (spec 09-architecture §1.2, plan decisions
 * 222, 229): subscribe / snapshot, the start / stop lifecycle, and the store and command registry
 * reached through the `ShellContext`.
 */
import { describe, expect, it, vi } from "vitest";
import { createPanelState } from "@/core/panel";
import { DEFAULT_LAYOUT_OPTIONS } from "@/core/model";
import { selectPanelOpen } from "@/core/selectors";
import { initialState } from "@/core/workspace";
import {
  callUi,
  type Controller,
  type ControllerFactory,
  createController,
  follow,
  type ShellContext,
  type SnapshotOf,
  startControllers,
} from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { registerPanelTools } from "@/shell-common/tools/panelTools";
import { harness } from "../core/fixtures";

/** A shell context over a fresh workspace, with `ui.panel.toggle` registered as a shell does. */
function shellContext(): ShellContext {
  const { store, registry } = harness(initialState);
  const layout = DEFAULT_LAYOUT_OPTIONS;
  registerPanelTools(registry, layout, createPanelState(store, layout, true));
  return { store, registry, layout, config: shellConfigOf() };
}

interface DrawerView {
  readonly open: boolean;
  readonly label: string;
}

interface DrawerController extends Controller<DrawerView> {
  readonly toggle: () => Promise<unknown>;
  readonly rename: (label: string) => void;
}

/**
 * A feature controller: `open` mirrors workspace state, `label` is
 * shell-local, `toggle` is a tool call.
 */
const createDrawer: ControllerFactory<DrawerController, { readonly label: string }> = (
  shell,
  { label },
) => {
  const open = () => selectPanelOpen(shell.store.getState(), shell.layout);
  const { controller, state } = createController<DrawerView>({ open: open(), label }, (own) =>
    follow(
      shell.store,
      (workspace) => selectPanelOpen(workspace, shell.layout),
      (next) => own.update((view) => (view.open === next ? view : { ...view, open: next })),
    ),
  );
  return {
    ...controller,
    toggle: () => callUi(shell, "ui.panel.toggle"),
    rename: (next) =>
      state.update((view) => (view.label === next ? view : { ...view, label: next })),
  };
};

describe("createController: subscribe / snapshot", () => {
  it("keeps the snapshot object until the state changes", () => {
    const first = { n: 1 };
    const { controller, state } = createController(first);
    expect(controller.snapshot()).toBe(first);
    state.set(first);
    state.update((current) => current);
    expect(controller.snapshot()).toBe(first);
    const second = { n: 2 };
    state.set(second);
    expect(controller.snapshot()).toBe(second);
    expect(state.get()).toBe(second);
  });

  it("notifies subscribers once per change and not for the same object", () => {
    const { controller, state } = createController({ n: 1 });
    const listener = vi.fn();
    controller.subscribe(listener);
    state.set(controller.snapshot());
    expect(listener).not.toHaveBeenCalled();
    state.update((current) => ({ n: current.n + 1 }));
    state.set({ n: 5 });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("stops notifying after the unsubscribe, the others unaffected", () => {
    const { controller, state } = createController(0);
    const gone = vi.fn();
    const kept = vi.fn();
    const off = controller.subscribe(gone);
    controller.subscribe(kept);
    off();
    state.set(1);
    expect(gone).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("shows a listener the new snapshot; a pass notifies the listeners it began with", () => {
    const { controller, state } = createController(0);
    const seen: number[] = [];
    const late = vi.fn();
    let offLate = (): void => undefined;
    controller.subscribe(() => {
      seen.push(controller.snapshot());
      offLate();
    });
    offLate = controller.subscribe(late);
    state.set(7);
    expect(seen).toEqual([7]);
    expect(late).toHaveBeenCalledTimes(1);
    state.set(8);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it("reports a throwing listener asynchronously and still runs the others", () => {
    const { controller, state } = createController(0);
    const kept = vi.fn();
    const failure = new Error("listener failed");
    controller.subscribe(() => {
      throw failure;
    });
    controller.subscribe(kept);
    const queued: (() => void)[] = [];
    const spy = vi.spyOn(globalThis, "queueMicrotask").mockImplementation((task) => {
      queued.push(task);
    });
    try {
      expect(() => state.set(1)).not.toThrow();
    } finally {
      spy.mockRestore();
    }
    expect(kept).toHaveBeenCalledTimes(1);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toThrow(failure);
  });
});

describe("createController: lifecycle", () => {
  it("attaches nothing until start, and works before it", () => {
    const setup = vi.fn();
    const { controller, state } = createController(0, setup);
    const listener = vi.fn();
    controller.subscribe(listener);
    state.set(1);
    expect(setup).not.toHaveBeenCalled();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(controller.snapshot()).toBe(1);
  });

  it("runs the setup's stops in reverse order, once", () => {
    const order: string[] = [];
    const { controller } = createController(0, () => [
      () => order.push("first"),
      () => order.push("second"),
    ]);
    const stop = controller.start();
    stop();
    stop();
    expect(order).toEqual(["second", "first"]);
  });

  it("takes a setup that returns one stop or none", () => {
    const stopped = vi.fn();
    const one = createController(0, () => stopped);
    one.controller.start()();
    expect(stopped).toHaveBeenCalledTimes(1);
    const none = createController(0, () => undefined);
    expect(() => none.controller.start()()).not.toThrow();
    expect(() => createController(0).controller.start()()).not.toThrow();
  });

  it("does not attach twice while started; the second stop does nothing", () => {
    const stopped = vi.fn();
    const setup = vi.fn(() => stopped);
    const { controller } = createController(0, setup);
    const stop = controller.start();
    const again = controller.start();
    expect(setup).toHaveBeenCalledTimes(1);
    again();
    expect(stopped).not.toHaveBeenCalled();
    stop();
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it("starts again after a stop, and an old stop leaves the new start alone", () => {
    const stopped = vi.fn();
    const setup = vi.fn(() => stopped);
    const { controller } = createController(0, setup);
    const first = controller.start();
    first();
    const second = controller.start();
    expect(setup).toHaveBeenCalledTimes(2);
    first();
    expect(stopped).toHaveBeenCalledTimes(1);
    second();
    expect(stopped).toHaveBeenCalledTimes(2);
  });

  it("startControllers starts in order and stops in reverse", () => {
    const order: string[] = [];
    const named = (name: string) =>
      createController(0, () => {
        order.push(`start ${name}`);
        return () => order.push(`stop ${name}`);
      }).controller;
    const stop = startControllers([named("a"), named("b")]);
    stop();
    expect(order).toEqual(["start a", "start b", "stop b", "stop a"]);
  });
});

describe("a controller on the shell context", () => {
  it("follow applies the selection at once and on every change, until stopped", async () => {
    const shell = shellContext();
    const seen: boolean[] = [];
    const stop = follow(
      shell.store,
      (state) => selectPanelOpen(state, shell.layout),
      (open) => seen.push(open),
    );
    expect(seen).toEqual([false]);
    await callUi(shell, "ui.panel.toggle");
    expect(seen).toEqual([false, true]);
    stop();
    await callUi(shell, "ui.panel.toggle");
    expect(seen).toEqual([false, true]);
  });

  it("callUi calls the tool as the ui caller, the only state change", async () => {
    const shell = shellContext();
    const callers: string[] = [];
    shell.registry.onToolCalled(({ detail }) => callers.push(`${detail.caller} ${detail.tool}`));
    const result = await callUi(shell, "ui.panel.toggle", { open: true });
    expect(result.isError).toBeFalsy();
    expect(callers).toEqual(["ui ui.panel.toggle"]);
    expect(selectPanelOpen(shell.store.getState(), shell.layout)).toBe(true);
  });

  it("mirrors workspace state while started and changes it by a tool call", async () => {
    const shell = shellContext();
    const drawer = createDrawer(shell, { label: "Drawer" });
    const listener = vi.fn();
    drawer.subscribe(listener);
    const before: SnapshotOf<DrawerController> = drawer.snapshot();
    expect(before).toEqual({ open: false, label: "Drawer" });
    const stop = drawer.start();
    expect(drawer.snapshot()).toBe(before);
    await drawer.toggle();
    expect(drawer.snapshot()).toEqual({ open: true, label: "Drawer" });
    expect(listener).toHaveBeenCalledTimes(1);
    drawer.rename("Drawer");
    expect(listener).toHaveBeenCalledTimes(1);
    drawer.rename("Panel");
    expect(drawer.snapshot()).toEqual({ open: true, label: "Panel" });
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it("catches up with the store on the next start", async () => {
    const shell = shellContext();
    const drawer = createDrawer(shell, { label: "Drawer" });
    drawer.start()();
    await drawer.toggle();
    expect(drawer.snapshot().open).toBe(false);
    const listener = vi.fn();
    drawer.subscribe(listener);
    const stop = drawer.start();
    expect(drawer.snapshot().open).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });
});
