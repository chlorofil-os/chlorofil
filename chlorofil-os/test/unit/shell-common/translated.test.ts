/**
 * Words the shells show come from `ShellStrings` (decision 219): the switcher's result count and
 * row names, and the field form's messages, in a translated mount.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { type FieldControl, parseFieldInput } from "@/shell-common/fields";
import { shellConfigOf } from "@/shell-common/strings";
import { ANNOUNCE_MS, createSwitcherController } from "@/shell-common/switcherController";
import { optionView } from "@/shell-common/switcherView";
import { build, card, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const config = shellConfigOf({
  strings: {
    resultCount: "{n} Treffer",
    resultCountOne: "Ein Treffer",
    switcherIn: "{title} in {path}",
    switcherCurrentName: "{title} (aktuell)",
    fieldMissing: "{label} fehlt",
    fieldNotNumber: "{label} ist keine Zahl",
    fieldProblem: "{label}: {problem}",
  },
});
const { strings } = config;

afterEach(() => {
  vi.useRealTimers();
});

describe("translated words (decision 219)", () => {
  it("announces the switcher's result count", () => {
    vi.useFakeTimers();
    const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
    const shell: ShellContext = { store, registry, layout: DEFAULT_LAYOUT_OPTIONS, config };
    const switcher = createSwitcherController(shell, {
      page: { frame: () => undefined, focusStage: () => undefined, focusLost: () => false },
    });
    switcher.open("> qqqzzz");
    vi.advanceTimersByTime(ANNOUNCE_MS);
    expect(switcher.snapshot().announcement).toBe("0 Treffer");
    switcher.setQuery("Card 1");
    vi.advanceTimersByTime(ANNOUNCE_MS);
    expect(switcher.snapshot().announcement).toBe("Ein Treffer");
  });

  it("names a switcher row", () => {
    const state = build(["a", ROOT_ID]);
    const node = { ...card(state, "a"), title: "A" };
    const row = { kind: "card", key: "card:a", node, location: "Home", current: true } as const;
    expect(optionView(row, state.tree, strings).label).toBe("A in Home (aktuell)");
  });

  it("words the field form's messages", () => {
    const control = (schema: FieldControl["field"]["schema"], kind: "number" | "string") =>
      ({
        field: { name: "due", label: "Frist", kind, required: true, schema },
        control: kind === "number" ? "number" : "text",
        value: "",
      }) as FieldControl;
    const number = control({ type: "number", maximum: 3 }, "number");
    expect(parseFieldInput(number, "", strings)).toEqual({ message: "Frist fehlt" });
    expect(parseFieldInput(number, "x", strings)).toEqual({ message: "Frist ist keine Zahl" });
    expect(parseFieldInput(number, "9", strings)).toEqual({
      message: expect.stringMatching(/^Frist: /) as string,
    });
  });
});
