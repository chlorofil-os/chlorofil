/**
 * Unit tests for dock tabs and tabs layout (spec 03-views §3.1, 05-shell §1.4, decisions 245–247).
 */
import { describe, expect, it } from "vitest";
import {
  capabilitiesOf,
  DOCK_SIDE_ID,
  DOCK_TYPE,
  isDockCard,
  isDockCardId,
  layoutSpecProblem,
  LINK_TYPE,
  linkTargetId,
  liveChildren,
  ROOT_ID,
  selectDescendantCount,
  selectDockActiveLinkId,
  selectDockActiveTargetId,
  selectDockLinks,
  selectDockNode,
  selectDockSlot,
  selectRowChildren,
  selectStageCard,
  selectVisibleTreeRows,
} from "@/core";
import { exportFile, parseExportFile } from "@/core/exportImport";
import { parseWorkspace } from "@/core/validate";
import { searchTitles } from "@/core/search";
import { arrivalProblem, placeProblem } from "@/core/rules";
import { apply, build, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const start = () => build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID], ["a1", "a"]);

describe("tabs layout and dock tabs (decisions 245–247)", () => {
  it("accepts the tabs layout and validates layoutOptions.active", () => {
    expect(layoutSpecProblem({ source: "children", layout: "tabs" })).toBeUndefined();
    expect(
      layoutSpecProblem({
        source: "children",
        layout: "tabs",
        options: { active: "card-1" },
      }),
    ).toBeUndefined();
    expect(
      layoutSpecProblem({
        source: "children",
        layout: "tabs",
        options: { active: 123 },
      }),
    ).toBe("options.active must be a string");
  });

  it("validates layoutOptions.close and newTab (decisions 261, 263)", () => {
    const tabs = (options: Record<string, unknown>) =>
      layoutSpecProblem({ source: "children", layout: "tabs", options });
    expect(tabs({ close: "delete", newTab: false })).toBeUndefined();
    expect(tabs({ close: "bin" })).toBe('options.close must be "trash" or "delete"');
    expect(tabs({ newTab: "no" })).toBe("options.newTab must be a boolean");
  });

  it("creates a dock card under root with layout tabs on first dock", () => {
    const docked = apply(start(), { type: "dock", id: "a" });
    expect(docked.ui.dockedCardId).toBe("a");

    const dockCard = selectDockNode(docked.tree, "side");
    expect(dockCard).toBeDefined();
    expect(dockCard?.type).toBe(DOCK_TYPE);
    expect(dockCard ? isDockCard(dockCard) : false).toBe(true);
    expect((dockCard?.data as { layout?: string } | undefined)?.layout).toBe("tabs");

    const links = selectDockLinks(docked.tree, "side");
    expect(links).toHaveLength(1);
    expect(links[0]?.type).toBe(LINK_TYPE);
    expect(selectDockActiveLinkId(docked.tree, "side")).toBe(links[0]?.id);
    expect(selectDockActiveTargetId(docked.tree, "side")).toBe("a");
    expect(selectDockSlot(docked, "a")).toBe("side");

    const targetNode = docked.tree.children.find((c) => c.id === "a");
    expect(targetNode).toBeDefined();
    expect(targetNode?.children.some((c) => c.id === "a1")).toBe(true);
  });

  it("docks multiple cards as tabs and activates the newly docked tab", () => {
    const s1 = apply(start(), { type: "dock", id: "a" });
    const s2 = apply(s1, { type: "dock", id: "b" });

    expect(s2.ui.dockedCardId).toBe("b");
    const links = selectDockLinks(s2.tree, "side");
    expect(links).toHaveLength(2);
    expect(selectDockActiveTargetId(s2.tree, "side")).toBe("b");
    expect(selectDockSlot(s2, "a")).toBe("side");
    expect(selectDockSlot(s2, "b")).toBe("side");
    expect(selectDockSlot(s2, "c")).toBeUndefined();
  });

  it("activates an existing tab when docking it again or via activateDockTab", () => {
    const s1 = apply(start(), { type: "dock", id: "a" });
    const s2 = apply(s1, { type: "dock", id: "b" });
    expect(selectDockActiveTargetId(s2.tree, "side")).toBe("b");

    const s3 = apply(s2, { type: "dock", id: "a" });
    expect(selectDockLinks(s3.tree, "side")).toHaveLength(2);
    expect(selectDockActiveTargetId(s3.tree, "side")).toBe("a");

    const s4 = apply(s3, { type: "activateDockTab", id: "b" });
    expect(selectDockActiveTargetId(s4.tree, "side")).toBe("b");
  });

  it("undocks a specific tab, activates the adjacent tab, and prunes dock card when empty", () => {
    const s1 = apply(start(), { type: "dock", id: "a" });
    const s2 = apply(s1, { type: "dock", id: "b" });
    const s3 = apply(s2, { type: "dock", id: "c" });
    expect(selectDockLinks(s3.tree, "side")).toHaveLength(3);
    expect(selectDockActiveTargetId(s3.tree, "side")).toBe("c");

    const s4 = apply(s3, { type: "undock", id: "c" });
    expect(selectDockLinks(s4.tree, "side")).toHaveLength(2);
    expect(selectDockActiveTargetId(s4.tree, "side")).toBe("b");
    expect(selectDockSlot(s4, "c")).toBeUndefined();

    const s5 = apply(s4, { type: "undock", id: "a" });
    expect(selectDockLinks(s5.tree, "side")).toHaveLength(1);
    expect(selectDockActiveTargetId(s5.tree, "side")).toBe("b");

    const s6 = apply(s5, { type: "undock", id: "b" });
    expect(s6.ui.dockedCardId).toBeUndefined();
    expect(selectDockNode(s6.tree, "side")).toBeUndefined();
    expect(selectDockSlot(s6, "b")).toBeUndefined();
  });

  it("undocks only the active tab when no card is named (07-commands §5.3)", () => {
    const three = ["a", "b", "c"].reduce((s, id) => apply(s, { type: "dock", id }), start());
    const mid = apply(three, { type: "activateDockTab", id: "b" });
    const s1 = apply(mid, { type: "undock" });
    expect(selectDockLinks(s1.tree, "side").map((l) => linkTargetId(l))).toEqual(["a", "c"]);
    expect(s1.ui.dockedCardId).toBe("c");
    const s2 = apply(s1, { type: "undock", position: "side" });
    expect(s2.ui.dockedCardId).toBe("a");
    const s3 = apply(s2, { type: "undock" });
    expect(s3.ui.dockedCardId).toBeUndefined();
    expect(selectDockNode(s3.tree, "side")).toBeUndefined();
  });

  it("keeps the old slot open when a moved card leaves other tabs behind", () => {
    const s1 = apply(apply(start(), { type: "dock", id: "a" }), { type: "dock", id: "b" });
    const s2 = apply(s1, { type: "dock", id: "a", position: "bottom" });

    expect(s2.ui.dockedCardId).toBe("b");
    expect(s2.ui.bottomDockedCardId).toBe("a");
    expect(selectDockLinks(s2.tree, "side")).toHaveLength(1);
    expect(selectDockSlot(s2, "b")).toBe("side");
    expect(selectDockSlot(s2, "a")).toBe("bottom");
  });

  it("lets a dock tab reorder in its dock card but never leave it by a move (decision 246)", () => {
    const docked = apply(apply(start(), { type: "dock", id: "a" }), { type: "dock", id: "b" });
    const [first, second] = selectDockLinks(docked.tree, "side");
    expect(placeProblem(docked.tree, second?.id ?? "", DOCK_SIDE_ID, false, 0)).toBe(true);
    const out = placeProblem(docked.tree, first?.id ?? "", ROOT_ID, false);
    expect(out === true ? "allowed" : out.code).toBe("childrenKept");
    const moved = apply(docked, {
      type: "move",
      id: second?.id ?? "",
      newParentId: DOCK_SIDE_ID,
      index: 0,
      stamp: STAMP,
    });
    expect(selectDockLinks(moved.tree, "side").map((l) => linkTargetId(l))).toEqual(["b", "a"]);
    expect(moved.ui.dockedCardId).toBe("b");
  });

  it("refuses any card arriving in a dock card by create, move or restore (decision 247)", () => {
    const docked = apply(start(), { type: "dock", id: "a" });
    const problem = arrivalProblem(docked.tree, DOCK_SIDE_ID, LINK_TYPE);
    expect(problem === true ? "allowed" : problem.code).toBe("childrenClosed");
  });

  it("drops a dock link when the target card is deleted or binned", () => {
    const s1 = apply(start(), { type: "dock", id: "a" });
    const s2 = apply(s1, { type: "dock", id: "b" });
    expect(selectDockLinks(s2.tree, "side")).toHaveLength(2);

    const s3 = apply(s2, { type: "delete", id: "b" });
    expect(selectDockLinks(s3.tree, "side")).toHaveLength(1);
    expect(selectDockActiveTargetId(s3.tree, "side")).toBe("a");

    const s4 = apply(s3, { type: "delete", id: "a" });
    expect(s4.ui.dockedCardId).toBeUndefined();
    expect(selectDockNode(s4.tree, "side")).toBeUndefined();
  });

  it("activates the right neighbour, else the left, when the active tab's card goes (05-shell §1.4)", () => {
    const four = build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID], ["d", ROOT_ID]);
    const docked = ["a", "b", "c", "d"].reduce((s, id) => apply(s, { type: "dock", id }), four);
    const onB = apply(docked, { type: "activateDockTab", id: "b" });
    const other = apply(onB, { type: "delete", id: "d" });
    expect(selectDockActiveTargetId(other.tree, "side")).toBe("b");
    const right = apply(other, { type: "delete", id: "b" });
    expect(selectDockLinks(right.tree, "side").map((l) => linkTargetId(l))).toEqual(["a", "c"]);
    expect(right.ui.dockedCardId).toBe("c");
    const left = apply(right, { type: "delete", id: "c" });
    expect(left.ui.dockedCardId).toBe("a");
  });

  it("excludes dock cards from tree rows, search, and export", () => {
    const docked = apply(start(), { type: "dock", id: "a" });
    const rows = selectVisibleTreeRows(docked.tree, []);
    expect(rows.some((r) => r.node.type === DOCK_TYPE)).toBe(false);
    expect(rows.some((r) => isDockCardId(r.node.id))).toBe(false);

    const hits = searchTitles(docked.tree, "Dock", []);
    expect(hits.some((h) => h.node.type === DOCK_TYPE)).toBe(false);

    const exported = exportFile(docked.tree, new Date());
    expect(exported.tree.children.some((c) => c.type === DOCK_TYPE)).toBe(false);

    expect(liveChildren(docked.tree).some((c) => c.type === DOCK_TYPE)).toBe(false);
  });

  it("updates link title when docked target card is renamed", () => {
    const docked = apply(start(), { type: "dock", id: "a" });
    expect(selectDockLinks(docked.tree, "side")[0]?.title).toBe("Card 1");

    const renamed = apply(docked, {
      type: "rename",
      id: "a",
      title: "Project Alpha",
      stamp: STAMP,
    });
    expect(selectDockLinks(renamed.tree, "side")[0]?.title).toBe("Project Alpha");
  });

  it("never includes dock card in root layout, stage card, or import", () => {
    const docked = apply(start(), { type: "dock", id: "a" });
    expect(liveChildren(docked.tree).some((c) => c.type === DOCK_TYPE)).toBe(false);
    expect(selectRowChildren(docked.tree).some((c) => c.type === DOCK_TYPE)).toBe(false);
    expect(selectDescendantCount(docked.tree, ROOT_ID)).toBe(4);

    expect(selectStageCard(docked.tree, DOCK_SIDE_ID)).toBe(ROOT_ID);

    const dockNode = selectDockNode(docked.tree, "side");
    expect(dockNode).toBeDefined();
    if (dockNode) {
      const caps = capabilitiesOf(dockNode);
      expect(caps.canRename).toBe(false);
      expect(caps.canResize).toBe(false);
      expect(caps.canDock).toBe(false);
      expect(caps.canCopy).toBe(false);
      expect(caps.canDelete).toBe(false);
    }

    const renamed = apply(docked, {
      type: "rename",
      id: DOCK_SIDE_ID,
      title: "Hacked",
      stamp: STAMP,
    });
    expect(renamed).toBe(docked);

    const exported = exportFile(docked.tree, new Date());
    if (dockNode) {
      const withDockInExport = {
        ...exported,
        tree: { ...exported.tree, children: [...exported.tree.children, dockNode] },
      };
      const imported = parseExportFile(withDockInExport, "container");
      expect(imported.ok).toBe(true);
      if (imported.ok) {
        expect(imported.tree.children.some((c) => c.type === DOCK_TYPE)).toBe(false);
      }
    }

    const parsed = parseWorkspace({
      tree: docked.tree,
      ui: docked.ui,
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.ui.dockedCardId).toBe("a");
      expect(selectDockSlot(parsed.state, "a")).toBe("side");
    }
  });
});
