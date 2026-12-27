/**
 * A URL naming a docked card (spec 05-shell §1.4, §2.5): it is never the stage card, so the hash is
 * put back to the stage's, whichever tab of the slot shows.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROOT_ID } from "@/core";
import { createHashSync } from "@/core/browser/history";
import { createStore } from "@/core/store";
import { reducer } from "@/core/workspace";
import { apply, build, registerTestTypes } from "./fixtures";

registerTestTypes();

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a URL naming a docked card", () => {
  it.each(["b", "c"])("is put back to the card on the stage (%s, c the tab shown)", (id) => {
    const place = { hash: `#/c/${id}` };
    vi.stubGlobal("location", place);
    vi.stubGlobal("history", {
      state: null,
      replaceState: (_state: unknown, _title: string, hash: string) => {
        place.hash = hash;
      },
    });
    vi.stubGlobal("window", {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    const store = createStore(
      reducer,
      apply(
        build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID]),
        { type: "focus", id: "a" },
        { type: "dock", id: "b" },
        { type: "dock", id: "c" },
      ),
    );
    const stop = createHashSync(store);
    expect(place.hash).toBe("#/c/a");
    expect(store.getState().ui.focusId).toBe("a");
    stop();
  });
});
