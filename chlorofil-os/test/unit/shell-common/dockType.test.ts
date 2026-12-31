/**
 * Docking needs the `dock` card type (decisions 285, 323): an app with `builtInTypes: false` that
 * registers no `dockType` gets `ui.card.dock` refused `unknownType` and no Dock items on the card
 * menu, and no dock card is written; with the type registered both come back.
 */
import { describe, expect, it, vi } from "vitest";
import { DOCK_TYPE, ROOT_ID, selectDockNode } from "@/core";
import { EMPTY_WATCHES } from "@/core/notifications";
import { cardMenuEntries, type CardMenuActions } from "@/shell-common/cardMenu";
import { DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { registerDockTools } from "@/shell-common/tools/panelTools";
import { build, card, harness, registerDockType, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const actions: CardMenuActions = {
  open: vi.fn(),
  beginRename: vi.fn(),
  openShare: vi.fn(),
  share: vi.fn(),
  copyId: vi.fn(),
  openPicker: vi.fn(),
  duplicate: vi.fn(),
  openSettings: vi.fn(),
  openHistory: vi.fn(),
  requestDelete: vi.fn(),
};

/** A workspace with container `a`, the dock tools (both slots) registered. */
function setup() {
  const state = build(["a", ROOT_ID]);
  const { store, registry } = harness(state);
  registerDockTools(registry, true);
  const menuKeys = () =>
    cardMenuEntries(
      {
        registry,
        strings: S,
        tree: store.getState().tree,
        node: card(store.getState(), "a"),
        focusId: ROOT_ID,
        pinned: [],
        pinnedRow: false,
        docked: null,
        bottomDocked: null,
        watches: EMPTY_WATCHES,
        shareOpens: false,
        cardIdShown: false,
      },
      actions,
    ).flatMap((entry) => (entry.kind === "item" ? [entry.key] : []));
  return { store, registry, menuKeys };
}

describe("docking without the dock type (decision 323)", () => {
  it("refuses ui.card.dock unknownType, offers no Dock item and writes no dock card", async () => {
    const { store, registry, menuKeys } = setup();
    const checked = registry.checkCall("ui.card.dock", { cardId: "a" }, "ui");
    expect(checked === true ? true : [checked.code, checked.params]).toEqual([
      "unknownType",
      { type: DOCK_TYPE },
    ]);
    expect(menuKeys()).not.toContain("dock");
    expect(menuKeys()).not.toContain("dockBottom");
    await registry.callTool("ui.card.dock", { cardId: "a" }, "ui");
    expect(selectDockNode(store.getState().tree)).toBeUndefined();
  });

  it("docks again once the app registers the type", async () => {
    const off = registerDockType();
    try {
      const { store, registry, menuKeys } = setup();
      expect(registry.checkCall("ui.card.dock", { cardId: "a" }, "ui")).toBe(true);
      expect(menuKeys()).toEqual(expect.arrayContaining(["dock", "dockBottom"]));
      await registry.callTool("ui.card.dock", { cardId: "a" }, "ui");
      expect(selectDockNode(store.getState().tree)?.type).toBe(DOCK_TYPE);
    } finally {
      off();
    }
  });
});
