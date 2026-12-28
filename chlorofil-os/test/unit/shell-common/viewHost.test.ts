/** A lazy card view's load in every shell (spec 03-views §1, 02-card-types §2.1). */
import { describe, expect, it, vi } from "vitest";
import { type CardView, ROOT_ID } from "@/core";
import type { NativeShell } from "@/shell-common/nativeShell";
import { createLazyView } from "@/shell-common/viewHost";
import { build, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

const view = (): CardView<never> => ({
  mount: () => ({ update: () => undefined, unmount: () => undefined }),
});

/** A lazy view controller with the failures its shell is told of. */
function lazyView() {
  const state = build(["a", ROOT_ID]);
  const onViewError = vi.fn();
  const shell = {
    context: { store: { getState: () => state } },
    views: { onViewError },
  } as unknown as NativeShell;
  return { lazy: createLazyView<never>(shell), onViewError };
}

const card = () => ({ id: "a", size: "full" as const });

describe("a lazy card view", () => {
  it("shows an eager view at once and a lazy one after its load", async () => {
    const { lazy } = lazyView();
    const eager = view();
    lazy.follow(eager, card);
    expect(lazy.snapshot()).toBe(eager);
    const loaded = view();
    lazy.follow(() => Promise.resolve({ default: loaded }), card);
    expect(lazy.snapshot()).toBe("loading");
    await flush();
    expect(lazy.snapshot()).toBe(loaded);
    lazy.follow(undefined, card);
    expect(lazy.snapshot()).toBeUndefined();
  });

  it("drops a load another view replaced, and one under way when it stops", async () => {
    const { lazy } = lazyView();
    const next = view();
    lazy.follow(() => Promise.resolve({ default: view() }), card);
    lazy.follow(next, card);
    await flush();
    expect(lazy.snapshot()).toBe(next);
    lazy.follow(() => Promise.resolve({ default: view() }), card);
    lazy.stop();
    await flush();
    expect(lazy.snapshot()).toBe("loading");
  });

  it("reports a failed load and tries again when followed again", async () => {
    const { lazy, onViewError } = lazyView();
    const loaded = view();
    const load = vi
      .fn<() => Promise<{ default: CardView<never> }>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ default: loaded });
    lazy.follow(load, card);
    await flush();
    expect(lazy.snapshot()).toMatchObject({ message: "offline" });
    expect(onViewError).toHaveBeenCalledOnce();
    expect(onViewError.mock.calls[0]?.[1]).toMatchObject({ phase: "view", cardId: "a" });
    lazy.follow(load, card);
    await flush();
    expect(lazy.snapshot()).toBe(loaded);
  });
});
