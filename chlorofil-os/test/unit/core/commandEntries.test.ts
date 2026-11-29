/**
 * Type-defined command entries (spec 02-card-types §2.7, decisions 161, 199): the `ui` call an
 * entry makes for the card it is shown for — a type action with `cardId` (`cardIds` for a batch
 * action) over the entry's `args`, a tool with fixed `args`, or a tool whose `args` are a function
 * of the card's id — and the type's entries followed by the app's.
 */
import { describe, expect, it } from "vitest";
import {
  actionToolName,
  type CommandEntry,
  commandEntriesOf,
  commandEntryCall,
  registerCommands,
} from "@/core/registry";
import { registerTestTypes } from "./fixtures";

registerTestTypes();

const ENTRY = { id: "c1", type: "entry" } as const;

describe("commandEntryCall", () => {
  it("binds a type action to the card: cardId over the entry's args", () => {
    const entry: CommandEntry = { action: "tick", args: { cardId: "other", extra: 1 } };
    expect(commandEntryCall(ENTRY, entry)).toEqual({
      tool: actionToolName("entry", "tick"),
      args: { cardId: "c1", extra: 1 },
    });
  });

  it("binds a batch action as cardIds of the one card", () => {
    expect(commandEntryCall(ENTRY, { action: "bump", args: { by: 2 } })).toEqual({
      tool: actionToolName("entry", "bump"),
      args: { by: 2, cardIds: ["c1"] },
    });
  });

  it("passes a tool's fixed args unchanged", () => {
    const entry: CommandEntry = { tool: { name: "workspace.import", args: { a: 1 } } };
    expect(commandEntryCall(ENTRY, entry)).toEqual({ tool: "workspace.import", args: { a: 1 } });
  });

  it("calls a tool's args function with the card's id (decision 199)", () => {
    const seen: string[] = [];
    const entry: CommandEntry = {
      tool: {
        name: "ui.file.download",
        args: (cardId) => {
          seen.push(cardId);
          return { cardId };
        },
      },
    };
    expect(commandEntryCall({ id: "f7", type: "file" }, entry)).toEqual({
      tool: "ui.file.download",
      args: { cardId: "f7" },
    });
    expect(commandEntryCall({ id: "f8", type: "file" }, entry).args).toEqual({ cardId: "f8" });
    expect(seen).toEqual(["f7", "f8"]);
  });
});

describe("commandEntriesOf", () => {
  it("lists the type's entries, then the app's for that type", () => {
    const app: CommandEntry = { tool: { name: "x.y", args: (cardId) => ({ cardId }) } };
    const off = registerCommands({ types: ["entry"], menu: [app] });
    const menu = commandEntriesOf("entry", "menu");
    expect(menu.map((e) => (e.tool ? e.tool.name : e.action))).toEqual(["tick", "x.y"]);
    expect(commandEntriesOf("note", "menu")).toEqual([]);
    off();
    expect(commandEntriesOf("entry", "menu")).toHaveLength(1);
  });
});
