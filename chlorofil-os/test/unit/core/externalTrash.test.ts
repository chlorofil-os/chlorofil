/**
 * An external client and the trash (decision 297, spec 07-commands §5.1): `workspace.card.trash` and
 * `workspace.card.restore` are offered to `external` and confirm like every write of that caller,
 * so a workspace with a trash can lose a card over WebMCP and get it back, while
 * `workspace.card.delete` still purges only bin items there.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { refusalOfResult } from "@/core/refusal";
import { build, childIds, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const start = build(["a", ROOT_ID], ["t", ROOT_ID, "trash"]);

describe("external and the trash", () => {
  it("offers workspace.card.trash and workspace.card.restore to external", () => {
    const { registry } = harness(start);
    const names = registry.listTools("external").map((tool) => tool.name);
    expect(names).toContain("workspace.card.trash");
    expect(names).toContain("workspace.card.restore");
  });

  it("asks first: declined without a dialog, moved to the trash once allowed", async () => {
    const { store, registry } = harness(start);
    const declined = await registry.callTool("workspace.card.trash", { cardId: "a" }, "external");
    expect(refusalOfResult(declined)?.code).toBe("declined");
    expect(childIds(store.getState(), "t")).toEqual([]);
    const asked: string[] = [];
    registry.setConfirmHandler((request) => {
      asked.push(request.tool);
      return Promise.resolve(true);
    });
    const trashed = await registry.callTool("workspace.card.trash", { cardId: "a" }, "external");
    expect(trashed.isError ?? false).toBe(false);
    expect(asked).toEqual(["workspace.card.trash"]);
    expect(childIds(store.getState(), "t")).toEqual(["a"]);
    const restored = await registry.callTool("workspace.card.restore", { cardId: "a" }, "external");
    expect(restored.isError ?? false).toBe(false);
    expect(asked).toEqual(["workspace.card.trash", "workspace.card.restore"]);
    expect(childIds(store.getState(), ROOT_ID)).toEqual(["a", "t"]);
  });

  it("still refuses an external delete of a live card when the workspace has a trash", () => {
    const { registry } = harness(start);
    const refused = registry.checkCall("workspace.card.delete", { cardId: "a" }, "external");
    expect(refused).not.toBe(true);
  });
});
