/**
 * The click-to-rename title and the card menu's History against a type's `controls` and the card's
 * state (decision 326): the title follows the menu's Rename (`controls.rename: "never"`, a lock,
 * the bin), and `controls.history: "never"` leaves History out of the card menu and the palette.
 */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID, type WorkspaceState } from "@/core/model";
import { getCardType, registerCardType } from "@/core/registry";
import { EMPTY_WATCHES } from "@/core/notifications";
import { cardMenuEntries, type CardMenuActions } from "@/shell-common/cardMenu";
import { titleEditable } from "@/shell-common/controls";
import { shellConfigOf, DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { switcherCommands } from "@/shell-common/switcher";
import { apply, build, card, harness, registerTestTypes, STAMP } from "../core/fixtures";

registerTestTypes();
const note = getCardType("note");
if (note) {
  registerCardType({ ...note, type: "fixed-name", controls: { rename: "never" } });
  registerCardType({ ...note, type: "no-history", controls: { history: "never" } });
}

const base = build(
  ["n", ROOT_ID, "note"],
  ["f", ROOT_ID, "fixed-name"],
  ["h", ROOT_ID, "no-history"],
  ["l", ROOT_ID, "latch"],
);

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

describe("controls.history (decision 326)", () => {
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
  const menuKeys = (id: string) => {
    const { registry } = harness(base);
    return cardMenuEntries(
      {
        registry,
        strings: S,
        tree: base.tree,
        node: card(base, id),
        focusId: ROOT_ID,
        pinned: [],
        pinnedRow: false,
        watches: EMPTY_WATCHES,
        shareOpens: false,
        cardIdShown: false,
      },
      actions,
    ).flatMap((entry) => (entry.kind === "item" ? [entry.key] : []));
  };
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
});
