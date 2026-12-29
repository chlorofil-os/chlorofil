/**
 * The Web Components shell's palette (spec 05-shell §4.2, §7): Rename and "New from template" run
 * the shell's own card actions, so the new card's title starts its edit and a floating panel hides.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { templatesType } from "@/builtins/templates";
import { createPageHolds, registerCardType } from "@/core";
import { ROOT_ID, TEMPLATES_TYPE } from "@/core/model";
import type { PaletteCommand } from "@/core/palette";
import { shellPage } from "@/elements/shellPage";
import { createShellModel } from "@/shell-common/shellModel";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { bootOf, flush } from "../shell-common/fixtures";

registerTestTypes();
registerCardType(templatesType);

beforeEach(() => {
  vi.stubGlobal("document", { activeElement: {}, body: null });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
    run();
    return 0;
  });
});
afterEach(() => vi.unstubAllGlobals());

/** The shell's actions and its open switcher over a workspace with a template `n` and a card `a`. */
function paletteOf() {
  const own = harness(build(["t", ROOT_ID, TEMPLATES_TYPE], ["n", "t"], ["a", ROOT_ID]));
  const { store, registry } = own;
  const startEditing = vi.fn();
  const shell = createShellModel(
    bootOf(own),
    { assistant: { options: false }, holds: createPageHolds() },
    shellPage({
      store,
      stage: {
        stagePage: { stage: () => null, tile: () => null, apply: () => Promise.resolve() },
        shadowRoot: null,
        focusTile: (id) => {
          shell.actions.bindTitle(id, () => ({ startEditing }));
          return true;
        },
        focusHeading: () => undefined,
        tileElement: () => null,
      },
      menuButton: () => undefined,
      dockCard: () => {
        throw new Error("no dock");
      },
    }),
  );
  shell.announcer.start();
  const { switcher, panel } = shell;
  const choose = (tool: string, args: PaletteCommand["args"]) => {
    switcher.open("> x");
    const command: PaletteCommand = { key: tool, tool, title: tool, args, fields: [] };
    switcher.choose({ kind: "command", key: tool, command });
  };
  return { registry, panel: panel.state, startEditing, choose };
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
