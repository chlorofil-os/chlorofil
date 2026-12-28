/**
 * The Web Components shell's palette (spec 05-shell §4.2, §7): Rename and "New from template" run
 * the shell's own card actions, so the new card's title starts its edit and a floating panel hides.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { templatesType } from "@/builtins/templates";
import { createPanelState, registerCardType } from "@/core";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID, TEMPLATES_TYPE } from "@/core/model";
import type { PaletteCommand } from "@/core/palette";
import { createShellActions } from "@/elements/actions";
import type { ShellContext } from "@/shell-common/controller";
import { createDialogController } from "@/shell-common/dialogController";
import { createDragController } from "@/shell-common/dragController";
import { createStageController } from "@/shell-common/stageController";
import { shellConfigOf } from "@/shell-common/strings";
import { createSwitcherController } from "@/shell-common/switcherController";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "../shell-common/fixtures";

registerTestTypes();
registerCardType(templatesType);

const layout = DEFAULT_LAYOUT_OPTIONS;

beforeEach(() => {
  vi.stubGlobal("document", { activeElement: {}, body: null });
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
    run();
    return 0;
  });
});
afterEach(() => vi.unstubAllGlobals());

/** The shell's actions and its open switcher over a workspace with a template `n` and a card `a`. */
function paletteOf() {
  const start = build(["t", ROOT_ID, TEMPLATES_TYPE], ["n", "t"], ["a", ROOT_ID]);
  const { store, registry } = harness(start);
  const context: ShellContext = { store, registry, layout, config: shellConfigOf() };
  const panel = createPanelState(store, layout, false);
  const startEditing = vi.fn();
  const shell = createShellActions({
    context,
    iconResolver: undefined,
    host: {} as Element,
    panel,
    stage: {
      focusTile: (id) => {
        shell.controller.bindTitle(id, () => ({ startEditing }));
        return true;
      },
      focusHeading: () => undefined,
    },
    stageController: createStageController(context, {
      page: {
        stage: () => null,
        tile: () => null,
        apply: () => Promise.resolve(),
      },
    }),
    drag: createDragController({ store, registry }),
    announce: () => undefined,
    watches: undefined,
    dialogs: createDialogController(context, {
      remove: () => undefined,
      runImport: () => undefined,
    }),
  });
  registry.onToolCalled((call) => void shell.controller.toolCalled(call));
  const switcher = createSwitcherController(context, {
    page: {
      frame: (run) => run(),
      focusStage: () => undefined,
      focusLost: () => false,
    },
    ...shell.palette,
  });
  const choose = (tool: string, args: PaletteCommand["args"]) => {
    switcher.open("> x");
    const command: PaletteCommand = { key: tool, tool, title: tool, args, fields: [] };
    switcher.choose({ kind: "command", key: tool, command });
  };
  return { registry, panel, startEditing, choose };
}

describe("the Web Components palette", () => {
  it("starts the title edit of a card made from a template", async () => {
    const { choose, startEditing } = paletteOf();
    choose("workspace.template.use", { templateId: "n", parentId: ROOT_ID });
    await flush();
    expect(startEditing).toHaveBeenCalledTimes(1);
  });

  it("hides a floating panel before Rename", () => {
    const { choose, registry, panel } = paletteOf();
    panel.startPeek();
    expect(panel.get().floating).toBe(true);
    const called = vi.spyOn(registry, "callTool");
    choose("workspace.card.rename", { cardId: "a" });
    expect(called.mock.calls.map(([tool]) => tool)).toEqual([
      "ui.panel.toggle",
      "ui.card.beginRename",
    ]);
  });
});
