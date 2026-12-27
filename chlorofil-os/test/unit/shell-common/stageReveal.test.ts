/**
 * The stage controller's own `reveal` (spec 05-shell §2.5, §2.10): what a leaf's URL asks for, one
 * reveal at a time with the ones a `workspace.nav.focus` result names.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { createStageController } from "@/shell-common/stageController";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

describe("stage controller: a reveal asked for", () => {
  it("goes to the page, and the next one or the stop cancels it", async () => {
    const { store, registry } = harness(
      build(["list", ROOT_ID], ["e", "list", "entry"], ["f", "list", "entry"]),
    );
    const log: string[] = [];
    const stage = createStageController(
      { store, registry },
      {
        page: {
          stage: () => null,
          tile: () => null,
          apply: (change) => change(),
          reveal: (id) => {
            log.push(`reveal ${id}`);
            return () => log.push(`cancel ${id}`);
          },
        },
      },
    );
    const stop = stage.start();
    stage.reveal("e");
    expect(log).toEqual(["reveal e"]);
    await registry.callTool("workspace.nav.focus", { cardId: "f" }, "ui");
    expect(log).toEqual(["reveal e", "cancel e", "reveal f"]);
    stop();
    expect(log).toEqual(["reveal e", "cancel e", "reveal f", "cancel f"]);
  });
});
