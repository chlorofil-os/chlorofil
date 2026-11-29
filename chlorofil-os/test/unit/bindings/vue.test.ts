/**
 * The Vue binding of the headless shell controllers (bindings/vue.ts `useController*`, plan
 * decisions 222, 229, 231) against the controllers, under decision 109's rules: Node, no DOM, no
 * test dependency. The composables run in a bare `effectScope` and in components mounted by a
 * Vue custom renderer over plain objects (`createRenderer`, Vue's own API), so the mount and
 * unmount lifecycle, `restartOn` and the re-render on a change are covered without a document.
 */
import {
  type Component,
  createRenderer,
  defineComponent,
  effectScope,
  h,
  nextTick,
  type RendererOptions,
  ref,
} from "vue";
import { describe, expect, it } from "vitest";
import {
  useControllerSelect,
  useControllerSnapshot,
  useControllerStart,
  useControllerWatch,
} from "@/bindings/vue";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { createToastController, type ToastSnapshot } from "@/shell-common/toastController";
import { registerNoticeTools } from "@/shell-common/tools/noticeTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { counter, labelOf } from "./fixtures";

registerTestTypes();

/** A node of the object tree the test renderer draws into. */
interface TestNode {
  readonly type: string;
  text: string;
  parent: TestNode | null;
  readonly children: TestNode[];
}

/** A detached node of `type`. */
function node(type: string, text = ""): TestNode {
  return { type, text, parent: null, children: [] };
}

/** The text a node and its descendants show. */
function textOf(target: TestNode): string {
  return target.text + target.children.map(textOf).join("");
}

/** Vue's renderer hooks over `TestNode`: no attributes or events, text and structure only. */
const nodeOps: RendererOptions<TestNode, TestNode> = {
  patchProp: () => undefined,
  insert(child, parent, anchor) {
    child.parent?.children.splice(child.parent.children.indexOf(child), 1);
    const at = anchor ? parent.children.indexOf(anchor) : -1;
    if (at < 0) parent.children.push(child);
    else parent.children.splice(at, 0, child);
    child.parent = parent;
  },
  remove(child) {
    child.parent?.children.splice(child.parent.children.indexOf(child), 1);
    child.parent = null;
  },
  createElement: (type) => node(type),
  createText: (text) => node("#text", text),
  createComment: () => node("#comment"),
  setText(target, text) {
    target.text = text;
  },
  setElementText(target, text) {
    for (const child of target.children.splice(0)) child.parent = null;
    target.text = text;
  },
  parentNode: (target) => target.parent,
  nextSibling(target) {
    const siblings = target.parent?.children ?? [];
    return siblings[siblings.indexOf(target) + 1] ?? null;
  },
};

const { render } = createRenderer(nodeOps);

/** Runs `use` in a new effect scope; returns what it returned and the scope's stop. */
function inScope<T>(use: () => T): { value: T; stop: () => void } {
  const scope = effectScope();
  const value = scope.run(use) as T;
  return { value, stop: () => scope.stop() };
}

/** Mounts `component` into a fresh root; returns the root and the unmount. */
function mount(component: Component): { root: TestNode; unmount: () => void } {
  const root = node("root");
  render(h(component), root);
  return { root, unmount: () => render(null, root) };
}

describe("Vue controller composables in an effect scope", () => {
  it("useControllerSnapshot follows the snapshot, the same object, until the scope stops", () => {
    const { controller, state } = counter();
    const { value: snapshot, stop } = inScope(() => useControllerSnapshot(controller));
    expect(snapshot.value).toBe(controller.snapshot());
    state.set({ count: 1, label: "one" });
    expect(snapshot.value).toBe(controller.snapshot());
    stop();
    state.set({ count: 2, label: "two" });
    expect(snapshot.value).toEqual({ count: 1, label: "one" });
  });

  it("useControllerSelect sets the ref only when the slice changes", () => {
    const { controller, state } = counter();
    const { value: label, stop } = inScope(() => useControllerSelect(controller, labelOf));
    expect(label.value).toBe("zero");
    state.update((now) => ({ ...now, count: 5 }));
    expect(label.value).toBe("zero");
    state.update((now) => ({ ...now, label: "changed" }));
    expect(label.value).toBe("changed");
    stop();
    state.update((now) => ({ ...now, label: "after" }));
    expect(label.value).toBe("changed");
  });

  it("useControllerStart starts at once and stops with the scope", () => {
    const { controller, started } = counter();
    const { stop } = inScope(() => useControllerStart(controller));
    expect(started()).toEqual({ starts: 1, stops: 0 });
    stop();
    expect(started()).toEqual({ starts: 1, stops: 1 });
  });

  it("useControllerStart restarts on a restartOn change", async () => {
    const { controller, started } = counter();
    const key = ref(0);
    const { stop } = inScope(() => useControllerStart(controller, { restartOn: key }));
    key.value = 1;
    await nextTick();
    expect(started()).toEqual({ starts: 2, stops: 1 });
    stop();
    key.value = 2;
    await nextTick();
    expect(started()).toEqual({ starts: 2, stops: 2 });
  });

  it("useControllerWatch reports slice changes, not the slice at the call", () => {
    const { controller, state } = counter();
    const changes: [number, number][] = [];
    const { stop } = inScope(() =>
      useControllerWatch(
        controller,
        (now) => now.count,
        (next, previous) => changes.push([next, previous]),
      ),
    );
    state.update((now) => ({ ...now, label: "same count" }));
    state.update((now) => ({ ...now, count: 3 }));
    stop();
    state.update((now) => ({ ...now, count: 4 }));
    expect(changes).toEqual([[3, 0]]);
  });
});

describe("Vue controller composables in a component", () => {
  it("useControllerStart starts on mount and stops on unmount", () => {
    const { controller, started } = counter();
    let inSetup: { starts: number; stops: number } | undefined;
    const Probe = defineComponent({
      setup() {
        useControllerStart(controller);
        inSetup = started();
        return () => h("div");
      },
    });
    const { unmount } = mount(Probe);
    expect(inSetup).toEqual({ starts: 0, stops: 0 });
    expect(started()).toEqual({ starts: 1, stops: 0 });
    unmount();
    expect(started()).toEqual({ starts: 1, stops: 1 });
  });

  it("a component re-renders a feature controller's slice", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID]));
    registerNoticeTools(registry);
    const shell: ShellContext = {
      store,
      registry,
      layout: DEFAULT_LAYOUT_OPTIONS,
      config: shellConfigOf(),
    };
    const toasts = createToastController(shell);
    const counts: [number, number][] = [];
    const Toasts = defineComponent({
      setup() {
        useControllerStart(toasts);
        const texts = useControllerSelect(toasts, (now: ToastSnapshot) =>
          now.toasts.map((toast) => toast.notice.text).join(),
        );
        useControllerWatch(
          toasts,
          (now) => now.toasts.length,
          (next, previous) => counts.push([next, previous]),
        );
        return () => h("div", texts.value);
      },
    });
    const { root, unmount } = mount(Toasts);
    expect(textOf(root)).toBe("");
    await registry.callTool("ui.notify", { level: "info", text: "One", sticky: true }, "ui");
    await registry.callTool("ui.notify", { level: "info", text: "Two", sticky: true }, "ui");
    await nextTick();
    expect(textOf(root)).toBe("One,Two");
    expect(counts).toEqual([
      [1, 0],
      [2, 1],
    ]);
    unmount();
    await registry.callTool("ui.notify", { level: "info", text: "Three", sticky: true }, "ui");
    expect(counts).toHaveLength(2);
  });
});
