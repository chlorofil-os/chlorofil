/**
 * A URL naming a leaf card (spec 05-shell §2.5, §2.10): its parent goes on the stage, the hash
 * becomes the parent's in the same history entry, and the shell is asked to reveal the leaf.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROOT_ID } from "@/core";
import { createHashSync } from "@/core/browser/history";
import { createStore } from "@/core/store";
import { reducer, type WorkspaceAction } from "@/core/workspace";
import { apply, build, registerTestTypes } from "./fixtures";

registerTestTypes();

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The hash sync at `hash`; `go` is a pasted URL, `pushed` the entries the sync itself added. */
function start(hash: string, ...actions: readonly WorkspaceAction[]) {
  const pushed: string[] = [];
  const revealed: string[] = [];
  let at = hash;
  let onHashChange: () => void = () => undefined;
  vi.stubGlobal("location", {
    get hash() {
      return at;
    },
    set hash(next: string) {
      pushed.push(next);
      at = next;
    },
  });
  vi.stubGlobal("history", {
    state: null,
    replaceState: (_state: unknown, _title: string, next: string) => {
      at = next;
    },
  });
  vi.stubGlobal("window", {
    addEventListener: (_type: string, listener: () => void) => {
      onHashChange = listener;
    },
    removeEventListener: () => undefined,
  });
  const store = createStore(
    reducer,
    apply(build(["list", ROOT_ID], ["other", ROOT_ID], ["leaf", "list", "entry"]), ...actions),
  );
  const stop = createHashSync(store, { onReveal: (id) => revealed.push(id) });
  const go = (next: string) => {
    at = next;
    onHashChange();
  };
  return { store, pushed, revealed, go, stop, hash: () => at };
}

describe("a URL naming a leaf", () => {
  it("shows its parent and reveals it on load, with no entry added", () => {
    const page = start("#/c/leaf");
    expect(page.store.getState().ui.focusId).toBe("list");
    expect(page.hash()).toBe("#/c/list");
    expect(page.pushed).toEqual([]);
    expect(page.revealed).toEqual(["leaf"]);
    page.stop();
  });

  it("does the same for a pasted URL, also with its parent on the stage already", () => {
    const page = start("#/");
    page.go("#/c/leaf");
    expect(page.store.getState().ui.focusId).toBe("list");
    page.go("#/c/leaf");
    expect(page.store.getState().ui.focusId).toBe("list");
    expect(page.hash()).toBe("#/c/list");
    expect(page.pushed).toEqual([]);
    expect(page.revealed).toEqual(["leaf", "leaf"]);
    page.stop();
  });

  it("keeps the stage when its parent is docked", () => {
    const page = start("#/c/leaf", { type: "focus", id: "other" }, { type: "dock", id: "list" });
    expect(page.store.getState().ui.focusId).toBe("other");
    expect(page.hash()).toBe("#/c/other");
    expect(page.pushed).toEqual([]);
    expect(page.revealed).toEqual(["leaf"]);
    page.stop();
  });

  it("reveals nothing for a card the stage shows itself", () => {
    const page = start("#/c/other");
    expect(page.store.getState().ui.focusId).toBe("other");
    expect(page.revealed).toEqual([]);
    page.stop();
  });
});
