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
import type { TenantEntry } from "@/core/workspaces";
import { DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { assistantDocked, workspaceMenuGroups } from "@/shell-common/workspaceMenu";
import { getCardType, registerCardType } from "@/core/registry";
import { apply, build, registerTestTypes } from "../core/fixtures";

registerTestTypes();
const note = getCardType("note");
if (note) registerCardType({ ...note, type: ASSISTANT_TYPE });

const base = build(["helper", ROOT_ID, ASSISTANT_TYPE], ["n", ROOT_ID, "note"]);
const ON = { import: true, export: true };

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
    transfer: ON,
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
      transfer: ON,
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

/** The menu's item keys per group, `refusal` answering every `canCall`, the rest of `input` given. */
function keysWith(
  refusal: (name: string) => true | { code: string; reason: string },
  input: Partial<Parameters<typeof workspaceMenuGroups>[0]> = {},
) {
  const registry = {
    listTools: () => [],
    checkCall: refusal,
  } as unknown as CommandRegistry;
  const groups = workspaceMenuGroups({
    registry,
    strings: S,
    theme: "dark",
    layout: "cards",
    layoutOptions: DEFAULT_LAYOUT_OPTIONS,
    transfer: ON,
    panelOpen: true,
    assistantOpen: false,
    tree: () => base.tree,
    workspaces: null,
    ...input,
  });
  return Object.fromEntries(groups.map((g) => [g.key, g.items.map((i) => i.key)]));
}

describe("system card items without their type (decision 323)", () => {
  const SYSTEM = ["templates", "activity", "shortcuts", "approvals", "debug"];
  const unknownType = { code: "unknownType", reason: "Unknown card type" };

  it("leaves out an item whose tool is refused for want of its card type", () => {
    const opens = new Set(["ui.activity.open", "ui.shortcuts.open", "ui.approvals.open"]);
    const keys = keysWith((name) =>
      opens.has(name) || name === "ui.debug.open" || name === "workspace.card.create"
        ? unknownType
        : true,
    );
    expect(keys["navigate"]).toEqual(["jump", "panel"]);
  });

  it("keeps an item refused for another reason, disabled", () => {
    const keys = keysWith((name) =>
      name.startsWith("ui.") && name.endsWith(".open")
        ? { code: "readOnly", reason: "You can only view this workspace" }
        : true,
    );
    expect(keys["navigate"]).toEqual(["jump", "panel", ...SYSTEM]);
  });
});

describe("workspace menu options of the mount and the directory (decisions 324, 325, 330)", () => {
  const tenant = (id: string): TenantEntry => ({ id, name: id, role: "member" });
  const workspaces = (manages: boolean, tenants: TenantEntry[] = []) => ({
    directory: [{ id: "w1", tenantId: "local", title: "One", createdAt: "", openedAt: "" }],
    manages,
    active: "w1",
    manage: () => undefined,
    tenants,
    activeTenant: "local",
    me: { id: "ada", name: "Ada" },
  });
  const noMembers = (name: string) =>
    name !== "workspace.members.setRole" || { code: "refused", reason: "No members here" };

  it("offers New workspace only while the directory manages workspaces", () => {
    expect(keysWith(() => true, { workspaces: workspaces(true) })["workspaces"]).toEqual([
      "ws-w1",
      "new-workspace",
      "manage-workspaces",
    ]);
    expect(keysWith(() => true, { workspaces: workspaces(false) })["workspaces"]).toEqual([
      "ws-w1",
      "manage-workspaces",
    ]);
  });

  it("leaves out Manage workspaces when its dialog would only list the workspaces again", () => {
    expect(keysWith(noMembers, { workspaces: workspaces(false) })["workspaces"]).toEqual(["ws-w1"]);
    expect(keysWith(noMembers, { workspaces: workspaces(true) })["workspaces"]).toEqual([
      "ws-w1",
      "new-workspace",
      "manage-workspaces",
    ]);
    const two = workspaces(false, [tenant("local"), tenant("acme")]);
    expect(keysWith(noMembers, { workspaces: two })["workspaces"]).toEqual([
      "ws-w1",
      "manage-workspaces",
    ]);
  });

  it("leaves out the Data items `transfer` turns off, and the group with none left", () => {
    expect(keysWith(() => true)["data"]).toEqual(["export", "markdown", "import"]);
    expect(keysWith(() => true, { transfer: { import: false, export: true } })["data"]).toEqual([
      "export",
      "markdown",
    ]);
    expect(keysWith(() => true, { transfer: { import: true, export: false } })["data"]).toEqual([
      "import",
    ]);
    expect(keysWith(() => true, { transfer: { import: false, export: false } })["data"]).toBe(
      undefined,
    );
  });
});
