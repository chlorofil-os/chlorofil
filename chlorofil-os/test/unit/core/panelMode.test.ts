/**
 * The navigation panel's mode (spec 05-shell §2.3, plan decision 223): docked at ≥ 1024px in both
 * layouts, an overlay below; `cards` keeps its open state in `ui.panelVisible`, the `classic`
 * overlay below 1024px is shell-local.
 */
import { describe, expect, it } from "vitest";
import type { LayoutOptions, ShellLayout } from "@/core/model";
import { createPanelState } from "@/core/panel";
import { createStore } from "@/core/store";
import { initialState, reducer } from "@/core/workspace";

const layoutOf = (shellLayout: ShellLayout): LayoutOptions => ({
  default: shellLayout,
  userCanChange: false,
});

/** A panel over a fresh store in `shellLayout`, `wide` or not. */
function panelIn(shellLayout: ShellLayout, wide: boolean) {
  const store = createStore(reducer, initialState);
  return { store, panel: createPanelState(store, layoutOf(shellLayout), wide) };
}

describe("panel mode (spec 05-shell §2.3, decision 223)", () => {
  it("docks at ≥ 1024px in both layouts and overlays below", () => {
    for (const layout of ["cards", "classic"] as const) {
      expect(panelIn(layout, true).panel.get().mode).toBe("docked");
      expect(panelIn(layout, false).panel.get().mode).toBe("overlay");
    }
  });

  it("follows the viewport width as it changes", () => {
    const { panel } = panelIn("cards", true);
    panel.setWide(false);
    expect(panel.get().mode).toBe("overlay");
    panel.setWide(true);
    expect(panel.get().mode).toBe("docked");
  });

  it("starts closed in `cards`, open in `classic`, and a docked open panel never floats", () => {
    expect(panelIn("cards", true).panel.get().open).toBe(false);
    const { store, panel } = panelIn("cards", true);
    store.dispatch({ type: "togglePanel", open: true });
    expect(panel.get()).toMatchObject({ mode: "docked", open: true, floating: false });
    expect(panelIn("classic", true).panel.get().open).toBe(true);
  });

  it("keeps the `cards` open state in the store on both widths; peeking floats", () => {
    const { store, panel } = panelIn("cards", false);
    expect(panel.localOpen()).toBeUndefined();
    store.dispatch({ type: "togglePanel", open: true });
    expect(panel.get()).toMatchObject({ mode: "overlay", open: true, floating: true });
    const closed = panelIn("cards", true).panel;
    closed.startPeek();
    expect(closed.get()).toMatchObject({ mode: "docked", peek: true, floating: true });
  });
});
