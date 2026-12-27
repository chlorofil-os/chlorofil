/**
 * The toast stack's controller (spec 05-shell §5, plan decisions 222, 229): the notices and their
 * blocked actions, the clear timers with hover and focus holds while started, the action and
 * Dismiss.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceStore } from "@/core";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID, type WorkspaceState } from "@/core/model";
import { createStore } from "@/core/store";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { createToastController } from "@/shell-common/toastController";
import { TOAST_MS, watchSyncNotices } from "@/shell-common/toasts";
import { registerNoticeTools } from "@/shell-common/tools/noticeTools";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

afterEach(() => {
  vi.useRealTimers();
});

/** A toast controller over root > a, b with the notice tools registered. */
function toastsOf() {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
  registerNoticeTools(registry);
  const shell: ShellContext = {
    store,
    registry,
    layout: DEFAULT_LAYOUT_OPTIONS,
    config: shellConfigOf(),
  };
  const toasts = createToastController(shell);
  const post = (args: Record<string, unknown>) =>
    registry.callTool("ui.notify", { level: "info", text: "Hello", ...args }, "ui");
  return { store, registry, toasts, post };
}

const texts = (toasts: ReturnType<typeof toastsOf>["toasts"]) =>
  toasts.snapshot().toasts.map((toast) => toast.notice.text);

describe("toast controller", () => {
  it("follows the store's notices while started, the same snapshot while nothing changed", async () => {
    const { toasts, post } = toastsOf();
    expect(texts(toasts)).toEqual([]);
    const stop = toasts.start();
    await post({ text: "One", sticky: true });
    await post({ text: "Two", sticky: true });
    expect(texts(toasts)).toEqual(["One", "Two"]);
    const before = toasts.snapshot();
    await post({ text: "", sticky: true }).catch(() => undefined);
    expect(toasts.snapshot()).toBe(before);
    stop();
    await post({ text: "Three", sticky: true });
    expect(texts(toasts)).toEqual(["One", "Two"]);
  });

  it("marks an action blocked while its tool refuses and runs only an unblocked one", async () => {
    const { registry, store, toasts, post } = toastsOf();
    toasts.start();
    await post({
      text: "Undo me",
      sticky: true,
      action: { label: "Undo", tool: "workspace.undo", args: { entryId: "missing" } },
    });
    await post({
      text: "Rename me",
      sticky: true,
      action: {
        label: "Rename",
        tool: "workspace.card.rename",
        args: { cardId: "a", title: "Ran" },
      },
    });
    const [refused, allowed] = toasts.snapshot().toasts;
    expect(refused?.blocked).toBe(true);
    expect(allowed?.blocked).toBe(false);
    const call = vi.spyOn(registry, "callTool");
    toasts.run(refused?.notice.id ?? "");
    expect(call).not.toHaveBeenCalledWith("workspace.undo", expect.anything(), "ui");
    toasts.run(allowed?.notice.id ?? "");
    await vi.waitFor(() => expect(texts(toasts)).toEqual(["Undo me"]));
    expect(store.getState().tree.children[0]?.title).toBe("Ran");
  });

  it("blocks an Undo once another card's change is recorded after its store change", async () => {
    const { registry, toasts, post } = toastsOf();
    toasts.start();
    const audited: string[] = [];
    registry.onToolCalled(({ detail }) => {
      if (detail.auditId !== undefined) audited.push(detail.auditId);
    });
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "A 2" }, "ui");
    const entryId = audited.at(-1) ?? "";
    await post({
      text: "Renamed",
      sticky: true,
      action: { label: "Undo", tool: "workspace.undo", args: { entryId } },
    });
    expect(toasts.snapshot().toasts[0]?.blocked).toBe(false);
    await registry.callTool("workspace.card.rename", { cardId: "b", title: "B 2" }, "ui");
    expect(audited.at(-1)).not.toBe(entryId);
    expect(toasts.snapshot().toasts[0]?.blocked).toBe(true);
  });

  it("dismisses a toast", async () => {
    const { toasts, post } = toastsOf();
    toasts.start();
    await post({ text: "Bye", sticky: true });
    const id = toasts.snapshot().toasts[0]?.notice.id ?? "";
    toasts.dismiss(id);
    await Promise.resolve();
    await Promise.resolve();
    expect(texts(toasts)).toEqual([]);
  });

  it("clears a non-sticky toast after its time, paused while held", async () => {
    vi.useFakeTimers();
    const { toasts, post } = toastsOf();
    toasts.start();
    await post({ text: "Brief" });
    const id = toasts.snapshot().toasts[0]?.notice.id ?? "";
    toasts.hold(id, "hover", true);
    await vi.advanceTimersByTimeAsync(TOAST_MS * 2);
    expect(texts(toasts)).toEqual(["Brief"]);
    toasts.hold(id, "hover", false);
    await vi.advanceTimersByTimeAsync(TOAST_MS);
    expect(texts(toasts)).toEqual([]);
  });

  it("shows a sync notice once, not again on a switch away and back", async () => {
    const { registry } = toastsOf();
    const call = vi.spyOn(registry, "callTool");
    const other = build();
    const refused = (id: string): WorkspaceState => ({
      ...build(["a", ROOT_ID]),
      sync: {
        state: "error",
        pending: 0,
        conflicts: [],
        dropped: [{ id, title: id }],
        rejected: [{ id, title: id, code: "locked", message: "Locked" }],
      },
    });
    const first = refused("a");
    const active = createStore((_state: WorkspaceState, next: WorkspaceState) => next, other);
    const stop = watchSyncNotices(
      active as unknown as WorkspaceStore,
      registry,
      shellConfigOf().strings,
    );
    for (const state of [first, other, first]) active.dispatch(state);
    await Promise.resolve();
    expect(call).toHaveBeenCalledTimes(2);
    active.dispatch(refused("b"));
    await Promise.resolve();
    expect(call).toHaveBeenCalledTimes(4);
    stop();
  });

  it("posts the shell's own notices", async () => {
    const { toasts } = toastsOf();
    toasts.start();
    toasts.notify("warning", "Card not found");
    await vi.waitFor(() => expect(texts(toasts)).toEqual(["Card not found"]));
    expect(toasts.snapshot().toasts[0]?.notice.level).toBe("warning");
  });
});
