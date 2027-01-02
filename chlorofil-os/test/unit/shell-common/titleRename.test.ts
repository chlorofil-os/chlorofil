/**
 * The click-to-rename title and the card menu's History against a type's `controls` and the card's
 * state (decision 326): the title follows the menu's Rename (`controls.rename: "never"`, a lock,
 * the bin), and `controls.history: "never"` leaves History out of the card menu and the palette.
 * A lock leaves Move to… out of the card menu and disables Rename and Delete (spec 05-shell §4.5);
 * `controls.resize` hides Size (decision 331).
 */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID, type WorkspaceState } from "@/core/model";
import { getCardType, registerCardType } from "@/core/registry";
import { EMPTY_WATCHES } from "@/core/notifications";
import { createPanelState } from "@/core/panel";
import { cardMenuEntries, type CardMenuActions } from "@/shell-common/cardMenu";
import { titleEditable } from "@/shell-common/controls";
import { shellConfigOf, DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { switcherCommands } from "@/shell-common/switcher";
import { registerUiTools } from "@/shell-common/tools/ui";
import { apply, build, card, harness, registerTestTypes, STAMP } from "../core/fixtures";

registerTestTypes();
const note = getCardType("note");
if (note) {
  registerCardType({ ...note, type: "fixed-name", controls: { rename: "never" } });
  registerCardType({ ...note, type: "no-history", controls: { history: "never" } });
}
const latch = getCardType("latch");
if (latch) {
  registerCardType({ ...latch, type: "latch-size-hide", controls: { resize: "hide" } });
  registerCardType({ ...latch, type: "latch-size-never", controls: { resize: "never" } });
}

const base = build(
  ["n", ROOT_ID, "note"],
  ["f", ROOT_ID, "fixed-name"],
  ["h", ROOT_ID, "no-history"],
  ["l", ROOT_ID, "latch"],
  ["sh", ROOT_ID, "latch-size-hide"],
  ["sn", ROOT_ID, "latch-size-never"],
);
const TILES = shellConfigOf({
  tiles: { resize: { menu: true, handle: true }, presets: [{ label: "Wide", cols: 2, rows: 1 }] },
}).tiles;

const editable = (state: WorkspaceState, id: string) =>
  titleEditable(harness(state).registry, state, id);

describe("the click-to-rename title (decision 326)", () => {
  it("is editable where the menu's Rename is", () => {
    expect(editable(base, "n")).toBe(true);
    expect(editable(base, "l")).toBe(true);
  });

  it("is plain text with controls.rename: never, a lock, or a card gone", () => {
    expect(editable(base, "f")).toBe(false);
    const shut = apply(base, { type: "setData", id: "l", data: { shut: true }, stamp: STAMP });
    expect(editable(shut, "l")).toBe(false);
    expect(editable(base, "gone")).toBe(false);
  });
});

describe("controls.history (decision 326) and a lock on the card menu", () => {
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
  const menu = (id: string, state: WorkspaceState = base, uiTools = false) => {
    const { registry, store } = harness(state);
    if (uiTools) {
      registerUiTools(registry, {
        layout: DEFAULT_LAYOUT_OPTIONS,
        panel: createPanelState(store, DEFAULT_LAYOUT_OPTIONS, true),
        hasTitle: () => true,
        beginRename: () => false,
        openSwitcher: () => undefined,
        openCardMenu: () => false,
        openSettings: () => undefined,
        openPicker: () => undefined,
      });
    }
    return cardMenuEntries(
      {
        registry,
        strings: S,
        tree: state.tree,
        node: card(state, id),
        focusId: ROOT_ID,
        pinned: [],
        pinnedRow: false,
        watches: EMPTY_WATCHES,
        shareOpens: false,
        cardIdShown: false,
        tiles: TILES,
      },
      actions,
    ).flatMap((entry) => (entry.kind === "item" ? [entry] : []));
  };
  const menuKeys = (id: string, state: WorkspaceState = base) =>
    menu(id, state).map((entry) => entry.key);
  const paletteTools = (id: string) => {
    const state = { ...base, ui: { ...base.ui, focusId: id } };
    const { registry } = harness(state);
    return switcherCommands(
      registry,
      state,
      ">History",
      DEFAULT_LAYOUT_OPTIONS,
      shellConfigOf(),
    ).map((command) => command.tool);
  };

  it("set to never leaves History out of the card menu and the palette", () => {
    expect(menuKeys("n")).toContain("history");
    expect(menuKeys("h")).not.toContain("history");
    expect(paletteTools("n")).toContain("workspace.card.history");
    expect(paletteTools("h")).not.toContain("workspace.card.history");
  });

  it("a lock leaves Move to… out, Rename and Delete disabled with the reason (spec 05-shell §4.5)", () => {
    expect(menu("l", base, true).map((entry) => entry.key)).toContain("move");
    const shut = apply(base, { type: "setData", id: "l", data: { shut: true }, stamp: STAMP });
    const items = menu("l", shut, true);
    expect(items.map((entry) => entry.key)).not.toContain("move");
    const reason = (key: string) => items.find((entry) => entry.key === key)?.disabledReason;
    expect(reason("rename")).toBe("This card is locked");
    expect(reason("delete")).toBe("This card is locked");
  });

  it("controls.resize: hide leaves Size out while locked, never always (decision 331)", () => {
    const shut = (state: WorkspaceState, id: string) =>
      apply(state, { type: "setData", id, data: { shut: true }, stamp: STAMP });
    const size = (id: string, state: WorkspaceState) =>
      menu(id, state, true).find((entry) => entry.key === "size");
    expect(size("l", shut(base, "l"))?.disabledReason).toBe("This card is locked");
    expect(size("sh", base)?.disabledReason).toBeNull();
    expect(size("sh", shut(base, "sh"))).toBeUndefined();
    expect(size("sn", base)).toBeUndefined();
  });
});
