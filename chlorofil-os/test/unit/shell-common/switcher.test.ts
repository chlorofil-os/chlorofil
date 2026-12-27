/**
 * The quick switcher's controller (spec 05-shell §2.7, §7, plan decisions 222, 229): open and
 * close, the rows and the active one, the list's keys, choosing a card or a command, the argument
 * form and the delayed "N results" announcement.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { JsonObject } from "@/core";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID, type WorkspaceState } from "@/core/model";
import type { PaletteCommand } from "@/core/palette";

import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import type { Option } from "@/shell-common/switcher";
import {
  ANNOUNCE_MS,
  createSwitcherController,
  type SwitcherOptions,
} from "@/shell-common/switcherController";
import { build, card, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

/**
 * A switcher controller over `start` (by default a workspace with cards `a` and `b`); the page
 * queues its frames (`frames()` runs them, those they queue too) and counts the focus moves to the
 * stage.
 */
function switcherOf(
  options: Partial<Omit<SwitcherOptions, "page">> = {},
  focusLost = true,
  start: WorkspaceState = build(["a", ROOT_ID], ["b", ROOT_ID]),
) {
  const { store, registry } = harness(start);
  const config = shellConfigOf();
  const shell: ShellContext = { store, registry, layout: DEFAULT_LAYOUT_OPTIONS, config };
  const queue: (() => void)[] = [];
  const moves = { stage: 0 };
  const switcher = createSwitcherController(shell, {
    page: {
      frame: (run) => queue.push(run),
      focusStage: () => {
        moves.stage += 1;
      },
      focusLost: () => focusLost,
    },
    ...options,
  });
  const frames = () => {
    for (let run = queue.shift(); run; run = queue.shift()) run();
  };
  const cardOption = (id: string): Option => ({
    kind: "card",
    key: `card:${id}`,
    node: card(store.getState(), id),
    location: "",
    current: false,
  });
  return { store, registry, strings: config.strings, switcher, frames, moves, cardOption };
}

/** The tools of the commands a switcher over `start` lists for `query` once `tool` has run. */
async function commandTools(
  options: Partial<Omit<SwitcherOptions, "page">>,
  start: WorkspaceState,
  [tool, args]: readonly [string, JsonObject],
  query: string,
): Promise<string[]> {
  const { switcher, registry } = switcherOf(options, true, start);
  await registry.callTool(tool, args, "ui");
  switcher.open(query);
  return switcher
    .snapshot()
    .options.flatMap((option) => (option.kind === "command" ? [option.command.tool] : []));
}

/** A command the palette would list, with one required text argument. */
const WITH_FIELD: PaletteCommand = {
  key: "test",
  tool: "test.missing",
  title: "Test",
  args: {},
  fields: [{ name: "text", label: "Text", kind: "string", schema: { type: "string" } }],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("switcher controller: open and close", () => {
  it("is closed at first, the same object while nothing changes", () => {
    const { switcher } = switcherOf();
    expect(switcher.snapshot()).toEqual({
      open: false,
      session: 0,
      query: "",
      groups: [],
      options: [],
      activeIndex: -1,
      hint: null,
      form: null,
      announcement: "",
    });
    expect(switcher.snapshot()).toBe(switcher.snapshot());
  });

  it("opens with the query typed in, a new session each time, and closes", () => {
    const { switcher } = switcherOf();
    const listener = vi.fn();
    switcher.subscribe(listener);
    switcher.open(">");
    expect(switcher.snapshot()).toMatchObject({ open: true, session: 1, query: ">" });
    switcher.open("");
    expect(switcher.snapshot()).toMatchObject({ open: true, session: 2, query: "" });
    switcher.close();
    expect(switcher.snapshot()).toMatchObject({ open: false, session: 2, options: [] });
    expect(listener).toHaveBeenCalledTimes(3);
    switcher.close();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("says what an empty list means, and nothing while there are rows", () => {
    const { switcher, strings } = switcherOf();
    switcher.open("");
    expect(switcher.snapshot().options).toEqual([]);
    expect(switcher.snapshot().hint).toBe("Type to search card titles.");
    switcher.setQuery(">");
    expect(switcher.snapshot().options.length).toBeGreaterThan(0);
    expect(switcher.snapshot().hint).toBeNull();
    switcher.setQuery("> qqqzzzxxx");
    expect(switcher.snapshot().options).toEqual([]);
    expect(switcher.snapshot().hint).toBe(strings.noCommandsMatch);
    expect(switcher.snapshot().activeIndex).toBe(-1);
    switcher.setQuery("qqqzzzxxx");
    expect(switcher.snapshot().options).toEqual([]);
    expect(switcher.snapshot().hint).toBe(strings.noTitleMatches);
  });

  it("lists commands alone in command mode, the first row active", () => {
    const { switcher } = switcherOf();
    switcher.open(">");
    const { options, groups, activeIndex } = switcher.snapshot();
    expect(options.length).toBeGreaterThan(1);
    expect(options.every((option) => option.kind === "command")).toBe(true);
    expect(groups.flatMap((group) => group.options)).toEqual(options);
    expect(activeIndex).toBe(0);
  });

  it("follows the workspace while open and started: the card left since is listed as recent", async () => {
    const { switcher, registry } = switcherOf();
    const stop = switcher.start();
    switcher.open("");
    expect(switcher.snapshot().options).toEqual([]);
    await registry.callTool("workspace.nav.focus", { cardId: "a" }, "ui");
    await flush();
    expect(switcher.snapshot().options.map((option) => option.key)).toEqual([`card:${ROOT_ID}`]);
    expect(switcher.snapshot().hint).toBeNull();
    stop();
    await registry.callTool("workspace.nav.focus", { cardId: "b" }, "ui");
    await flush();
    expect(switcher.snapshot().options.map((option) => option.key)).toEqual([`card:${ROOT_ID}`]);
  });
});

describe("switcher controller: the active row and the keys", () => {
  it("moves the active row with the arrows and wraps", () => {
    const { switcher } = switcherOf();
    switcher.open(">");
    const last = switcher.snapshot().options.length - 1;
    expect(switcher.key("ArrowUp")).toBe(true);
    expect(switcher.snapshot().activeIndex).toBe(last);
    expect(switcher.key("ArrowDown")).toBe(true);
    expect(switcher.snapshot().activeIndex).toBe(0);
    expect(switcher.key("ArrowDown")).toBe(true);
    expect(switcher.snapshot().activeIndex).toBe(1);
  });

  it("takes the arrows and Enter only, and no key while closed", () => {
    const { switcher } = switcherOf();
    expect(switcher.key("ArrowDown")).toBe(false);
    switcher.open("> qqqzzzxxx");
    expect(switcher.key("a")).toBe(false);
    expect(switcher.key("Escape")).toBe(false);
    expect(switcher.key("ArrowDown")).toBe(true);
    expect(switcher.key("Enter")).toBe(true);
    expect(switcher.snapshot().open).toBe(true);
  });

  it("makes a row active by its index and ignores one out of range", () => {
    const { switcher } = switcherOf();
    switcher.open(">");
    switcher.setActive(1);
    expect(switcher.snapshot().activeIndex).toBe(1);
    switcher.setActive(-1);
    switcher.setActive(switcher.snapshot().options.length);
    expect(switcher.snapshot().activeIndex).toBe(1);
  });

  it("starts at the first row again when the query changes", () => {
    const { switcher } = switcherOf();
    switcher.open(">");
    switcher.setActive(1);
    switcher.setQuery(">");
    expect(switcher.snapshot().activeIndex).toBe(0);
  });
});

describe("switcher controller: choosing", () => {
  it("closes on a card, navigates to it and focuses the stage in the next frame", () => {
    const navigate = vi.fn();
    const { switcher, frames, moves, cardOption } = switcherOf({ navigate });
    switcher.open("");
    switcher.choose(cardOption("a"));
    expect(switcher.snapshot().open).toBe(false);
    expect(navigate).toHaveBeenCalledWith("a");
    expect(moves.stage).toBe(0);
    frames();
    expect(moves.stage).toBe(1);
  });

  it("focuses the card by the tool without a navigate", async () => {
    const { switcher, store, cardOption } = switcherOf();
    switcher.open("");
    switcher.choose(cardOption("a"));
    await flush();
    expect(store.getState().ui.focusId).toBe("a");
  });

  it("chooses nothing while closed", () => {
    const navigate = vi.fn();
    const { switcher, cardOption } = switcherOf({ navigate });
    switcher.choose(cardOption("a"));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("offers Delete and Empty trash only with the shell's confirmations", async () => {
    const plain = build(["a", ROOT_ID], ["b", ROOT_ID]);
    const focusA = ["workspace.nav.focus", { cardId: "a" }] as const;
    const withTrash = build(["t", ROOT_ID, "trash"], ["a", ROOT_ID], ["b", ROOT_ID]);
    const trashA = ["workspace.card.trash", { cardId: "a" }] as const;
    const confirmed = { requestDelete: vi.fn(), requestEmptyTrash: vi.fn() };
    expect(await commandTools(confirmed, plain, focusA, "> delete")).toContain(
      "workspace.card.delete",
    );
    expect(await commandTools({}, plain, focusA, "> delete")).not.toContain(
      "workspace.card.delete",
    );
    expect(await commandTools(confirmed, withTrash, trashA, "> empty")).toContain(
      "workspace.trash.empty",
    );
    expect(await commandTools({}, withTrash, trashA, "> empty")).not.toContain(
      "workspace.trash.empty",
    );
  });

  it("runs Delete through the shell's confirmation once the dialog is gone", () => {
    const requestDelete = vi.fn();
    const { switcher, frames, moves } = switcherOf({ requestDelete });
    switcher.open(">");
    const command: PaletteCommand = {
      key: "delete",
      tool: "workspace.card.delete",
      title: "Delete",
      args: { cardId: "a" },
      fields: [],
    };
    switcher.choose({ kind: "command", key: command.key, command });
    expect(switcher.snapshot().open).toBe(false);
    expect(requestDelete).not.toHaveBeenCalled();
    frames();
    expect(requestDelete).toHaveBeenCalledWith("a");
    expect(moves.stage).toBe(1);
  });

  it("leaves focus where the command put it", () => {
    const beginRename = vi.fn();
    const { switcher, frames, moves } = switcherOf({ beginRename }, false);
    switcher.open(">");
    const command: PaletteCommand = {
      key: "rename",
      tool: "workspace.card.rename",
      title: "Rename",
      args: {},
      fields: [{ name: "title", label: "Title", kind: "string", schema: { type: "string" } }],
    };
    switcher.choose({ kind: "command", key: command.key, command });
    frames();
    expect(beginRename).toHaveBeenCalledWith(ROOT_ID);
    expect(moves.stage).toBe(0);
  });
});

describe("switcher controller: the argument form", () => {
  it("opens the form for a command with required arguments and goes back to the list", () => {
    const { switcher } = switcherOf();
    switcher.open(">");
    const rows = switcher.snapshot().options.length;
    switcher.choose({ kind: "command", key: WITH_FIELD.key, command: WITH_FIELD });
    const { form, open } = switcher.snapshot();
    expect(open).toBe(true);
    expect(form?.command).toBe(WITH_FIELD);
    expect(form?.values).toEqual({ text: "" });
    expect(switcher.key("ArrowDown")).toBe(false);
    switcher.back();
    expect(switcher.snapshot().form).toBeNull();
    expect(switcher.snapshot().options).toHaveLength(rows);
  });

  it("names the first field without a value and clears its message when it changes", () => {
    const { switcher } = switcherOf();
    switcher.open(">");
    switcher.choose({ kind: "command", key: WITH_FIELD.key, command: WITH_FIELD });
    expect(switcher.run()).toBe("text");
    expect(switcher.snapshot().form?.invalid["text"]).toEqual(expect.any(String));
    switcher.setField("text", "hello");
    expect(switcher.snapshot().form?.invalid).toEqual({});
    expect(switcher.snapshot().form?.values).toEqual({ text: "hello" });
  });

  it("keeps what is typed while a refused command was running", async () => {
    const { switcher } = switcherOf();
    const refused = { ...WITH_FIELD, tool: "workspace.nav.focus", args: { cardId: "gone" } };
    switcher.open(">");
    switcher.choose({ kind: "command", key: refused.key, command: refused });
    switcher.setField("text", "first");
    expect(switcher.run()).toBeUndefined();
    switcher.setField("text", "second");
    await flush();
    expect(switcher.snapshot().form?.error).toEqual(expect.any(String));
    expect(switcher.snapshot().form?.values).toEqual({ text: "second" });
  });

  it("runs nothing without a form", () => {
    const { switcher } = switcherOf();
    switcher.open(">");
    expect(switcher.run()).toBeUndefined();
    switcher.setField("text", "x");
    expect(switcher.snapshot().form).toBeNull();
  });
});

describe("switcher controller: announcement", () => {
  it("announces the number of rows after typing stops, not before", () => {
    vi.useFakeTimers();
    const { switcher } = switcherOf();
    switcher.open(">");
    const n = switcher.snapshot().options.length;
    vi.advanceTimersByTime(ANNOUNCE_MS - 1);
    expect(switcher.snapshot().announcement).toBe("");
    vi.advanceTimersByTime(1);
    expect(switcher.snapshot().announcement).toBe(`${String(n)} results`);
  });

  it("starts the wait again when the query changes, and counts one result as such", () => {
    vi.useFakeTimers();
    const { switcher } = switcherOf();
    switcher.open(">");
    vi.advanceTimersByTime(ANNOUNCE_MS - 1);
    switcher.setQuery("> qqqzzzxxx");
    vi.advanceTimersByTime(ANNOUNCE_MS - 1);
    expect(switcher.snapshot().announcement).toBe("");
    vi.advanceTimersByTime(1);
    expect(switcher.snapshot().announcement).toBe("0 results");
    switcher.setQuery("Card 1");
    expect(switcher.snapshot().options.map((option) => option.key)).toEqual(["card:a"]);
    vi.advanceTimersByTime(ANNOUNCE_MS);
    expect(switcher.snapshot().announcement).toBe("1 result");
  });

  it("announces nothing for an empty query, in the form, or once closed", () => {
    vi.useFakeTimers();
    const { switcher } = switcherOf();
    switcher.open("");
    vi.advanceTimersByTime(ANNOUNCE_MS);
    expect(switcher.snapshot().announcement).toBe("");
    switcher.setQuery(">");
    switcher.choose({ kind: "command", key: WITH_FIELD.key, command: WITH_FIELD });
    vi.advanceTimersByTime(ANNOUNCE_MS);
    expect(switcher.snapshot().announcement).toBe("");
    switcher.back();
    switcher.close();
    vi.advanceTimersByTime(ANNOUNCE_MS);
    expect(switcher.snapshot().announcement).toBe("");
  });
});
