/**
 * The shell prompts and page holds of the view contract (spec 03-views §1.7, 05-shell §1.5,
 * decision 195): `createPageHolds`, the request checks `confirmProblem` and `pickProblem`,
 * `pickedValue`, and `ctx.confirm`, `ctx.pick` and `ctx.holdPage` through `contextBuilderFor`
 * with and without the host hooks, before and after the mount closes.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import { type ContextHost, contextBuilderFor } from "@/core/context";
import { createPageHolds, NO_HOLD } from "@/core/pageHold";
import { createStore } from "@/core/store";
import { confirmProblem, type PickOptions, pickedValue, pickProblem } from "@/core/view";
import { reducer } from "@/core/workspace";
import { build, registerTestTypes } from "./fixtures";

registerTestTypes();

const OPTIONS: PickOptions<string> = {
  items: [
    { value: "a", label: "A" },
    { value: "b", label: "B", disabled: true },
    { value: "c", label: "C", description: "third" },
  ],
  selected: "a",
};

/** A full context of card `a` on a host with `extra`, and its builder. */
function fullOf(extra: Partial<ContextHost> = {}) {
  const store = createStore(reducer, build(["a", "root"]));
  const registry = createCommandRegistry(store, { audit: createAuditLog() });
  const host: ContextHost = {
    store,
    registry,
    mountLayout: () => ({ unmount: () => undefined }),
    mountChildIcons: () => ({ unmount: () => undefined }),
    ...extra,
  };
  const builder = contextBuilderFor(host, "a", "full");
  const ctx = builder.build(store.getState());
  if (!ctx) throw new Error("no ctx");
  return { ctx, builder };
}

const anchor = {} as HTMLElement;

describe("createPageHolds", () => {
  it("lists holds oldest first, notifies on every change, and releases once", () => {
    const holds = createPageHolds();
    let calls = 0;
    const off = holds.subscribe(() => (calls += 1));
    const first = holds.hold("Uploading 3 files");
    const second = holds.hold("Exporting");
    expect(holds.get().map((h) => h.reason)).toEqual(["Uploading 3 files", "Exporting"]);
    const before = holds.get();
    expect(holds.get()).toBe(before);
    first.release();
    first.release();
    expect(holds.get().map((h) => h.reason)).toEqual(["Exporting"]);
    expect(calls).toBe(3);
    off();
    second.release();
    expect(holds.get()).toEqual([]);
    expect(calls).toBe(3);
  });
});

describe("request checks", () => {
  it("confirmProblem wants a title and string labels", () => {
    expect(confirmProblem({ title: "Delete?" })).toBeUndefined();
    expect(confirmProblem({ title: "" })).toBe("title must be a non-empty string");
    expect(confirmProblem({ title: "x", confirmLabel: 3 })).toContain("confirmLabel");
    expect(confirmProblem({ title: "x", destructive: "yes" })).toContain("destructive");
    expect(confirmProblem(null)).toBe("the request is not an object");
  });

  it("pickProblem wants unique string or number values with labels", () => {
    expect(pickProblem(OPTIONS)).toBeUndefined();
    expect(pickProblem({ items: [] })).toBe("items must be a non-empty list");
    const badValue = "an item's value must be a string or a finite number";
    expect(pickProblem({ items: [{ value: {}, label: "x" }] })).toBe(badValue);
    expect(pickProblem({ items: [{ value: Number.NaN, label: "x" }] })).toBe(badValue);
    expect(pickProblem({ items: [{ value: 1 }] })).toContain("label");
    expect(
      pickProblem({
        items: [
          { value: 1, label: "x" },
          { value: 1, label: "y" },
        ],
      }),
    ).toContain("two items");
    expect(pickProblem({ items: [{ value: 1, label: "x" }], label: 2 })).toBe(
      "label must be a string",
    );
  });

  it("pickedValue keeps only an enabled item's value", () => {
    expect(pickedValue(OPTIONS, "c")).toBe("c");
    expect(pickedValue(OPTIONS, "b")).toBeNull();
    expect(pickedValue(OPTIONS, "z")).toBeNull();
    expect(pickedValue(OPTIONS, null)).toBeNull();
  });
});

describe("ctx.confirm, ctx.pick, ctx.holdPage", () => {
  it("without host hooks: false, null and a no-op hold", async () => {
    const { ctx } = fullOf();
    await expect(ctx.confirm({ title: "Sure?" })).resolves.toBe(false);
    await expect(ctx.pick(anchor, OPTIONS)).resolves.toBeNull();
    expect(ctx.holdPage("Busy")).toBe(NO_HOLD);
  });

  it("forwards valid requests and the mount's signal to the host", async () => {
    const seen: unknown[] = [];
    const { ctx, builder } = fullOf({
      confirm: (request, signal) => {
        seen.push(request.title, signal === builder.signal);
        return Promise.resolve(true);
      },
      pick: (_anchor, options) => Promise.resolve(options.items[2]?.value ?? null),
    });
    await expect(ctx.confirm({ title: "Sure?" })).resolves.toBe(true);
    await expect(ctx.pick(anchor, OPTIONS)).resolves.toBe("c");
    expect(seen).toEqual(["Sure?", true]);
  });

  it("refuses invalid requests and answers that are not an enabled item", async () => {
    let asked = 0;
    const { ctx } = fullOf({
      confirm: () => {
        asked += 1;
        return Promise.resolve(true);
      },
      pick: () => Promise.resolve("b"),
    });
    await expect(ctx.confirm({ title: "" })).resolves.toBe(false);
    expect(asked).toBe(0);
    await expect(ctx.pick(anchor, OPTIONS)).resolves.toBeNull();
    await expect(ctx.pick(anchor, { items: [] })).resolves.toBeNull();
  });

  it("an open prompt resolves false / null at unmount; calls after it do not reach the host", async () => {
    let asked = 0;
    const pending = <T>(signal: AbortSignal, late: T) =>
      new Promise<T>((resolve) => {
        asked += 1;
        signal.addEventListener("abort", () => resolve(late));
      });
    const { ctx, builder } = fullOf({
      confirm: (_request, signal) => pending(signal, true),
      pick: (_anchor, _options, signal) => pending(signal, "c"),
    });
    const confirmed = ctx.confirm({ title: "Sure?" });
    const picked = ctx.pick(anchor, OPTIONS);
    builder.close();
    await expect(confirmed).resolves.toBe(false);
    await expect(picked).resolves.toBeNull();
    await expect(ctx.confirm({ title: "Again?" })).resolves.toBe(false);
    expect(asked).toBe(2);
  });

  it("view holds go to the host's holds and are released at unmount", () => {
    const holds = createPageHolds();
    const { ctx, builder } = fullOf({ hold: holds.hold });
    const one = ctx.holdPage("Uploading");
    ctx.holdPage("Converting");
    expect(holds.get().map((h) => h.reason)).toEqual(["Uploading", "Converting"]);
    one.release();
    expect(holds.get().map((h) => h.reason)).toEqual(["Converting"]);
    builder.close();
    expect(holds.get()).toEqual([]);
    expect(ctx.holdPage("Late")).toBe(NO_HOLD);
    expect(holds.get()).toEqual([]);
  });
});
