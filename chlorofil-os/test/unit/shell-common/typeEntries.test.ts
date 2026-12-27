/**
 * Type-defined entries as the shells show them (spec 02-card-types §2.7, 05-shell §4.11, decisions
 * 161, 270, 293): `when` gets the card's data, summary and `{ id, type }`, so an app entry can
 * single out the root; a false or throwing `when` hides the entry; `icon` and `label` read the
 * same, and `from` reads another card's, hiding the entry while there is none.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROOT_ID, type WorkspaceState } from "@/core/model";
import { type CommandEntry, registerCommands, type Summary } from "@/core/registry";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { entrySources, menuEntries, typeEntries } from "@/shell-common/typeEntries";
import { apply, build, card, harness, registerTestTypes, STAMP } from "../core/fixtures";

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
      typeEntries(
        registry,
        DEFAULT_SHELL_STRINGS,
        state.tree,
        card(state, id),
        SUMMARY,
        "menu",
      ).map((e) => e.label);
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
    const shown = typeEntries(
      registry,
      DEFAULT_SHELL_STRINGS,
      state.tree,
      card(state, "n1"),
      SUMMARY,
      "menu",
    );
    expect(shown.map((e) => e.label)).toEqual(["Shown"]);
    expect(shown[0]?.args).toEqual({ cardId: "n1" });
  });
});

/** `note` data `{ text }` set on card `id`. */
const noteText = (state: WorkspaceState, id: string, text: string) =>
  apply(state, { type: "setData", id, data: { text }, stamp: STAMP });

/** The text a `note` card's data holds. */
const textOf = (data: unknown) => (data as { text?: string }).text ?? "";

/** A toolbar entry on `project` cards that reads the first `note` card, as a play button does. */
const PLAY: CommandEntry = {
  from: "note",
  label: (data) => (textOf(data) === "on" ? "Pause" : "Play"),
  icon: (data) => ({ name: textOf(data) === "on" ? "pause" : "play" }),
  tool: { name: "workspace.card.query", args: (cardId) => ({ cardId }) },
};

describe("typeEntries icon, label and from", () => {
  it("reads icon and label from the from card, and follows its changes", () => {
    let state = build(["p1", ROOT_ID, "project"], ["n1", ROOT_ID, "note"]);
    const { registry } = harness(state);
    offs.push(registerCommands({ types: ["project"], toolbar: [PLAY] }));
    const shown = () =>
      typeEntries(
        registry,
        DEFAULT_SHELL_STRINGS,
        state.tree,
        card(state, "p1"),
        SUMMARY,
        "toolbar",
      ).map((e) => [e.label, e.icon, e.args]);
    state = noteText(state, "n1", "off");
    expect(shown()).toEqual([["Play", { name: "play" }, { cardId: "p1" }]]);
    state = noteText(state, "n1", "on");
    expect(shown()).toEqual([["Pause", { name: "pause" }, { cardId: "p1" }]]);
  });

  it("hides the entry while the workspace has no live card of the from type", () => {
    let state = build(["p1", ROOT_ID, "project"], ["n1", ROOT_ID, "note"]);
    const { registry } = harness(state);
    offs.push(registerCommands({ types: ["project"], toolbar: [PLAY] }));
    const count = () =>
      typeEntries(
        registry,
        DEFAULT_SHELL_STRINGS,
        state.tree,
        card(state, "p1"),
        SUMMARY,
        "toolbar",
      ).length;
    expect(count()).toBe(1);
    state = apply(state, { type: "delete", id: "n1" });
    expect(count()).toBe(0);
  });

  it("reads the shown card when there is no from, with the card's own data", () => {
    const state = noteText(build(["n1", ROOT_ID, "note"]), "n1", "on");
    const { registry } = harness(state);
    const own: CommandEntry = {
      ...(PLAY.label === undefined ? {} : { label: PLAY.label }),
      ...(PLAY.icon === undefined ? {} : { icon: PLAY.icon }),
      tool: { name: "workspace.card.query", args: (cardId) => ({ cardId }) },
    };
    offs.push(registerCommands({ types: ["note"], menu: [own] }));
    const [first] = typeEntries(
      registry,
      DEFAULT_SHELL_STRINGS,
      state.tree,
      card(state, "n1"),
      SUMMARY,
      "menu",
    );
    expect([first?.label, first?.icon]).toEqual(["Pause", { name: "pause" }]);
  });

  it("hides the entry when icon or label throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const state = build(["n1", ROOT_ID, "note"]);
    const { registry } = harness(state);
    const boom = () => {
      throw new Error("boom");
    };
    offs.push(
      registerCommands({
        types: ["note"],
        menu: [
          { ...entry("Bad icon", undefined), icon: boom },
          { ...entry("Bad label", undefined), label: boom },
          entry("Shown", undefined),
        ],
      }),
    );
    const labels = typeEntries(
      registry,
      DEFAULT_SHELL_STRINGS,
      state.tree,
      card(state, "n1"),
      SUMMARY,
      "menu",
    ).map((e) => e.label);
    expect(labels).toEqual(["Shown"]);
  });
});

describe("menuEntries", () => {
  it("lists a toolbar entry past the cap whose tool a menu entry calls with other arguments", () => {
    const state = build(["n1", ROOT_ID, "note"]);
    const { registry } = harness(state);
    const query = (label: string, limit: number): CommandEntry => ({
      label,
      tool: { name: "workspace.card.query", args: (cardId) => ({ cardId, query: { limit } }) },
    });
    offs.push(
      registerCommands({
        types: ["note"],
        menu: [query("Ten", 10)],
        toolbar: [query("One", 1), query("Two", 2), query("Ten again", 10)],
      }),
    );
    const labels = menuEntries(
      registry,
      DEFAULT_SHELL_STRINGS,
      state.tree,
      card(state, "n1"),
      SUMMARY,
    ).map((e) => e.label);
    expect(labels).toEqual(["Ten", "Two"]);
  });
});

describe("entrySources", () => {
  it("is the same array until a from card changes", () => {
    let state = build(["p1", ROOT_ID, "project"], ["n1", ROOT_ID, "note"], ["n2", ROOT_ID, "note"]);
    offs.push(registerCommands({ types: ["project"], toolbar: [PLAY] }));
    const first = entrySources(state.tree, "project", "toolbar");
    expect(first).toEqual([card(state, "n1")]);
    state = noteText(state, "n2", "elsewhere");
    expect(entrySources(state.tree, "project", "toolbar")).toBe(first);
    state = noteText(state, "n1", "on");
    const next = entrySources(state.tree, "project", "toolbar");
    expect(next).not.toBe(first);
    expect(next).toEqual([card(state, "n1")]);
    expect(entrySources(state.tree, "note", "toolbar")).toEqual([]);
  });
});
