/**
 * The workspace menu's Assistant item (spec 05-shell §1.2, §1.4): checked while an assistant card
 * is docked in either slot, in any tab, and unchecking undocks that card and no other.
 */
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_TYPE,
  type CardNode,
  ROOT_ID,
  TEMPLATES_TYPE,
  type WorkspaceState,
} from "@/core/model";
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

describe("the workspace menu's Templates item (spec 05-shell §1.2, 02-card-types §4)", () => {
  const templates = (tree: WorkspaceState["tree"], refused: string) => {
    const registry = {
      listTools: () => [],
      checkCall: (name: string) =>
        name !== refused || { code: "refused", reason: "You can only view this workspace" },
    } as unknown as CommandRegistry;
    const groups = workspaceMenuGroups({
      registry,
      strings: S,
      theme: "dark",
      layout: "cards",
      layoutOptions: DEFAULT_LAYOUT_OPTIONS,
      panelOpen: true,
      assistantOpen: false,
      tree: () => tree,
      workspaces: null,
    });
    const items = groups.find((g) => g.key === "navigate")?.items;
    return items?.find((i) => i.key === "templates")?.disabledReason;
  };

  it("is disabled with the reason while there is no templates card and none may be created", () => {
    expect(templates(base.tree, "workspace.card.create")).toBe("You can only view this workspace");
    expect(templates(base.tree, "workspace.nav.focus")).toBeNull();
  });

  it("only opens the templates card there is", () => {
    const { tree } = base;
    const made = { ...tree.children[1], id: "tpl", type: TEMPLATES_TYPE } as CardNode;
    const withCard = { ...tree, children: [...tree.children, made] };
    expect(templates(withCard, "workspace.card.create")).toBeNull();
  });
});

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
