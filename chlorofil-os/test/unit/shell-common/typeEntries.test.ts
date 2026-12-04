/**
 * Type-defined entries as the shells show them (spec 02-card-types §2.7, 05-shell §4.11, decisions
 * 161, 270): `when` gets the card's data, summary and `{ id, type }`, so an app entry can single
 * out the root; a false or throwing `when` hides the entry.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROOT_ID } from "@/core/model";
import { type CommandEntry, registerCommands, type Summary } from "@/core/registry";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { typeEntries } from "@/shell-common/typeEntries";
import { build, card, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const SUMMARY: Summary = { text: "Seen" };

/** An app menu entry labelled `label` that queries the card it is shown for. */
function entry(label: string, when: CommandEntry["when"]): CommandEntry {
  return {
    label,
    tool: { name: "workspace.card.query", args: (cardId) => ({ cardId }) },
    ...(when ? { when } : {}),
  };
}

let offs: (() => void)[] = [];

afterEach(() => {
  for (const off of offs) off();
  offs = [];
  vi.restoreAllMocks();
});

describe("typeEntries when", () => {
  it("gets the card's data, summary, id and type; an entry can single out the root", () => {
    const state = build(["n1", ROOT_ID, "note"]);
    const { registry } = harness(state);
    const seen: unknown[] = [];
    offs.push(
      registerCommands({
        menu: [
          entry("Root only", (data, summary, target) => {
            seen.push({ data, summary, target });
            return target.id === ROOT_ID;
          }),
        ],
      }),
    );
    const labels = (id: string) =>
      typeEntries(registry, DEFAULT_SHELL_STRINGS, card(state, id), SUMMARY, "menu").map(
        (e) => e.label,
      );
    expect(labels(ROOT_ID)).toContain("Root only");
    expect(labels("n1")).not.toContain("Root only");
    const root = card(state, ROOT_ID);
    const note = card(state, "n1");
    expect(seen).toEqual([
      { data: root.data, summary: SUMMARY, target: { id: ROOT_ID, type: root.type } },
      { data: note.data, summary: SUMMARY, target: { id: "n1", type: "note" } },
    ]);
  });

  it("hides the entry when when throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const state = build(["n1", ROOT_ID, "note"]);
    const { registry } = harness(state);
    offs.push(
      registerCommands({
        types: ["note"],
        menu: [
          entry("Throws", () => {
            throw new Error("boom");
          }),
          entry("Shown", undefined),
        ],
      }),
    );
    const shown = typeEntries(registry, DEFAULT_SHELL_STRINGS, card(state, "n1"), SUMMARY, "menu");
    expect(shown.map((e) => e.label)).toEqual(["Shown"]);
    expect(shown[0]?.args).toEqual({ cardId: "n1" });
  });
});
