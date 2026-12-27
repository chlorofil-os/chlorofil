/**
 * The workspace menu's Assistant item (spec 05-shell §1.2, §1.4): checked while an assistant card
 * is docked in either slot, in any tab, and unchecking undocks that card and no other.
 */
import { describe, expect, it } from "vitest";
import { ASSISTANT_TYPE, ROOT_ID, type WorkspaceState } from "@/core/model";
import { DEFAULT_LAYOUT_OPTIONS } from "@/core";
import type { CommandRegistry } from "@/core/commandTypes";
import { DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { assistantDocked, workspaceMenuGroups } from "@/shell-common/workspaceMenu";
import { getCardType, registerCardType } from "@/core/registry";
import { apply, build, registerTestTypes } from "../core/fixtures";

registerTestTypes();
const note = getCardType("note");
if (note) registerCardType({ ...note, type: ASSISTANT_TYPE });

const base = build(["helper", ROOT_ID, ASSISTANT_TYPE], ["n", ROOT_ID, "note"]);

/** The calls that choosing Assistant makes in `state`. */
function chosen(state: WorkspaceState) {
  const calls: unknown[] = [];
  const registry = {
    listTools: () => [{ name: "ui.assistant.open" }],
    checkCall: () => true,
    callTool: (name: string, args: unknown) => {
      calls.push([name, args]);
      return Promise.resolve({ content: [] });
    },
  } as unknown as CommandRegistry;
  const groups = workspaceMenuGroups({
    registry,
    strings: S,
    theme: "dark",
    layout: "cards",
    layoutOptions: DEFAULT_LAYOUT_OPTIONS,
    panelOpen: true,
    assistantOpen: assistantDocked(state, ASSISTANT_TYPE),
    tree: () => state.tree,
    workspaces: null,
  });
  groups.find((g) => g.key === "assistant")?.items[0]?.onSelect();
  return calls;
}

describe("the workspace menu's Assistant item (spec 05-shell §1.2)", () => {
  it("undocks the assistant in the bottom slot, not the note in the side one", () => {
    const state = apply(
      base,
      { type: "dock", id: "helper", position: "bottom" },
      { type: "dock", id: "n", position: "side" },
    );
    expect(assistantDocked(state, ASSISTANT_TYPE)).toBe(true);
    expect(chosen(state)).toEqual([["ui.card.undock", { cardId: "helper" }]]);
  });

  it("counts and undocks an assistant in a background dock tab", () => {
    const state = apply(base, { type: "dock", id: "helper" }, { type: "dock", id: "n" });
    expect(state.ui.dockedCardId).toBe("n");
    expect(assistantDocked(state, ASSISTANT_TYPE)).toBe(true);
    expect(chosen(state)).toEqual([["ui.card.undock", { cardId: "helper" }]]);
  });

  it("opens the assistant while none is docked", () => {
    const state = apply(base, { type: "dock", id: "n" });
    expect(assistantDocked(state, ASSISTANT_TYPE)).toBe(false);
    expect(chosen(state)).toEqual([["ui.assistant.open", {}]]);
  });
});
