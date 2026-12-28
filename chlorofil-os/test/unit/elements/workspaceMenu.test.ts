/**
 * The workspace menu the Web Components shell opens with its one menu (spec 05-shell §1.3, §3.2):
 * type-ahead over its two columns, and the conflicts item (spec 06-persistence-sync §1.1).
 */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID, type WorkspaceState } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { createDialogController } from "@/shell-common/dialogController";
import { createMenuController } from "@/shell-common/menuController";
import { itemModels } from "@/shell-common/menuEntries";
import { createPanelController } from "@/shell-common/panelController";
import { shellConfigOf } from "@/shell-common/strings";
import { workspaceMenuView } from "@/shell-common/workspaceMenuEntries";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

function menuOf(state: WorkspaceState) {
  const { store, registry } = harness(state);
  const context: ShellContext = {
    store,
    registry,
    layout: DEFAULT_LAYOUT_OPTIONS,
    config: shellConfigOf(),
  };
  const dialogs = createDialogController(context, { remove: vi.fn(), runImport: vi.fn() });
  const { entries, describedBy } = workspaceMenuView(
    {
      context,
      panel: createPanelController(context, { wide: true }),
      dialogs,
      workspaces: null,
      manageWorkspaces: { set: vi.fn() },
    },
    "status",
  );
  const items = itemModels(entries);
  let focused = 0;
  const controller = createMenuController({
    items: () => items,
    page: {
      focused: () => focused,
      focus: (index) => {
        focused = index;
      },
      focusSubmenu: vi.fn(),
      returnFocus: vi.fn(),
      tabOut: vi.fn(),
    },
    onClose: vi.fn(),
  });
  return { controller, dialogs, describedBy, items, at: () => items[focused]?.key };
}

describe("the workspace menu", () => {
  it("moves by type-ahead across its columns, wrapping", () => {
    const { controller, at } = menuOf(build(["a", ROOT_ID]));
    expect(at()).toBe("jump");
    controller.key({ key: "e" });
    expect(at()).toBe("export");
    controller.key({ key: "e" });
    expect(at()).toBe("markdown");
    controller.key({ key: "J" });
    expect(at()).toBe("jump");
  });

  it("ends in an item that opens the conflict dialog while conflicts are listed", () => {
    const state = build(["a", ROOT_ID]);
    expect(menuOf(state).describedBy).toBe("status");
    const conflicts = [{ id: "a", title: "A", fields: ["title"] }];
    const { controller, dialogs, describedBy, items } = menuOf({
      ...state,
      sync: { state: "conflict", pending: 0, conflicts },
    });
    expect(describedBy).toBeUndefined();
    expect(items.at(-1)?.label).toBe("1 conflict");
    controller.choose(items.length - 1);
    expect(dialogs.snapshot().conflicts).toBe(true);
  });
});
