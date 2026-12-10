/**
 * A create that names its card's id (spec 07-commands §5.1, decision 283): the card gets that id,
 * a second create with it is refused `idTaken` (also while the card sits in the trash), and an id
 * that is not a UUID is refused as invalid arguments.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { refusalOfResult } from "@/core/refusal";
import { selectNode } from "@/core/selectors";
import { build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const ID = "0b5c1f0e-6f0a-4c3e-9d58-2a4a8f1d7c11";

describe("workspace.card.create with an id", () => {
  it("gives the card the id it names", () => {
    const { store, registry } = harness(build());
    const result = registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, title: "Named", id: ID },
      "ui",
    );
    expect(result.isError).toBeFalsy();
    expect((result.structuredContent as { id: string }).id).toBe(ID);
    expect(selectNode(store.getState().tree, ID)?.title).toBe("Named");
  });

  it("refuses a second create with the same id and adds nothing", () => {
    const { store, registry } = harness(build());
    registry.callToolSync("workspace.card.create", { parentId: ROOT_ID, id: ID }, "ui");
    const before = store.getState().tree;
    const again = registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, title: "Twice", id: ID },
      "ui",
    );
    expect(refusalOfResult(again)?.code).toBe("idTaken");
    expect(refusalOfResult(again)?.params).toEqual({ cardId: ID });
    expect(store.getState().tree).toBe(before);
  });

  it("refuses a taken id under another parent", () => {
    const { registry } = harness(build(["p", ROOT_ID, "project"]));
    registry.callToolSync("workspace.card.create", { parentId: "p", id: ID }, "ui");
    const elsewhere = registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, id: ID },
      "ui",
    );
    expect(refusalOfResult(elsewhere)?.code).toBe("idTaken");
  });

  it("refuses an id that is not a UUID", () => {
    const { registry } = harness(build());
    for (const id of ["root", "", "not-a-uuid"]) {
      const result = registry.callToolSync(
        "workspace.card.create",
        { parentId: ROOT_ID, id },
        "ui",
      );
      expect(refusalOfResult(result)?.code).toBe("invalidArguments");
    }
  });
});
