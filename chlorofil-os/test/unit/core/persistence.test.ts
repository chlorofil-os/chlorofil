/**
 * The persisted `ui` (spec 01-model §1.3, decision 157): the multi-selection is never written, and
 * a selection change alone does not start a save. And the save loop's `applyExternal` (decision
 * 265): tool approvals another tab stored are adopted, added or revoked, without a write back.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPersistence, type PersistedState } from "@/core/browser/storage";
import { persistedUi, ROOT_ID, samePersistedUi } from "@/core/model";
import { createStore } from "@/core/store";
import { reducer } from "@/core/workspace";
import { apply, build, registerTestTypes } from "./fixtures";

registerTestTypes();

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The page events the save loop listens to, as no-ops (Node has no DOM). */
function stubPage(): void {
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  vi.stubGlobal("window", target);
}

describe("persisted ui (decision 157)", () => {
  const s = build(["a", ROOT_ID], ["b", ROOT_ID]);
  const selected = apply(s, { type: "select", ids: ["a", "b"] });

  it("persistedUi leaves the selection out; samePersistedUi ignores it", () => {
    expect(persistedUi(selected.ui)).not.toHaveProperty("selection");
    expect(persistedUi(s.ui)).toBe(s.ui);
    expect(samePersistedUi(s.ui, selected.ui)).toBe(true);
    expect(samePersistedUi(s.ui, apply(s, { type: "setTheme", theme: "light" }).ui)).toBe(false);
  });

  it("the save loop never writes the selection and does not save for a selection change", async () => {
    vi.useFakeTimers();
    stubPage();
    const saved: PersistedState[] = [];
    const store = createStore(reducer, s);
    const persistence = createPersistence(
      store,
      {
        load: () => Promise.resolve(null),
        save: (state) => {
          saved.push(state);
          return Promise.resolve();
        },
      },
      {},
    );
    store.dispatch({ type: "select", ids: ["a", "b"] });
    await vi.advanceTimersByTimeAsync(3000);
    expect(saved).toHaveLength(0);
    store.dispatch({ type: "setTheme", theme: "light" });
    await vi.advanceTimersByTimeAsync(3000);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.ui).not.toHaveProperty("selection");
    expect(saved[0]?.ui.theme).toBe("light");
    persistence.discard();
  });
});

describe("external changes (decision 265)", () => {
  const s = build(["a", ROOT_ID], ["b", ROOT_ID]);

  it("applyExternal adopts external toolApprovals changes (add and revoke) without writing back", async () => {
    vi.useFakeTimers();
    stubPage();
    const saved: PersistedState[] = [];
    let onExternal: ((state: PersistedState) => void) | undefined;
    const store = createStore(reducer, s);
    const persistence = createPersistence(
      store,
      {
        load: () => Promise.resolve(null),
        save: (state) => {
          saved.push(state);
          return Promise.resolve();
        },
        subscribe: (listener) => {
          onExternal = listener;
          return () => {
            onExternal = undefined;
          };
        },
      },
      {},
    );
    const withApproval = apply(s, {
      type: "setToolApproval",
      key: "external:workspace.card.rename",
      allowed: true,
    });
    onExternal?.({ tree: withApproval.tree, ui: withApproval.ui });
    await vi.waitFor(() => {
      expect(store.getState().ui.toolApprovals).toEqual(["external:workspace.card.rename"]);
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(saved).toHaveLength(0);

    onExternal?.({ tree: s.tree, ui: s.ui });
    await vi.waitFor(() => {
      expect(store.getState().ui.toolApprovals).toBeUndefined();
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(saved).toHaveLength(0);
    persistence.discard();
  });
});
