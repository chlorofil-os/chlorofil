/**
 * A surface whose components are used more than once (spec 08-assistant §4: at most 200
 * components): every use is drawn, so the uses count, and a small file cannot ask for a drawing
 * that never ends.
 */
import { describe, expect, it } from "vitest";
import { a2uiProblem, firstText, MAX_A2UI_COMPONENTS } from "@/core/a2ui";

const row = (id: string, children: readonly string[]) => ({
  id,
  component: { Row: { children: { explicitList: children } } },
});
const text = (id: string, literalString: string) => ({
  id,
  component: { Text: { text: { literalString } } },
});
const surface = (components: readonly object[], root = "c0") => ({
  version: "0.8",
  root,
  components,
  dataModel: {},
});

/** `length` rows, each holding the next one twice: 2^length - 1 drawn. */
const doubling = (length: number) =>
  Array.from({ length }, (_, i) =>
    row(`c${String(i)}`, i + 1 < length ? [`c${String(i + 1)}`, `c${String(i + 1)}`] : []),
  );

describe("components used more than once", () => {
  it("refuses a surface that draws more than the most components", () => {
    expect(a2uiProblem(surface(doubling(8)))).toMatch(/at most 200 components/);
    expect(a2uiProblem(surface(doubling(MAX_A2UI_COMPONENTS)))).toMatch(/at most 200 components/);
  });

  it("takes a component used twice within it", () => {
    const data = surface([row("c0", ["t", "r", "t"]), row("r", ["t"]), text("t", "Hi")]);
    expect(a2uiProblem(data)).toBeNull();
    expect(firstText(data as never)).toBe("Hi");
    expect(a2uiProblem(surface(doubling(7)))).toBeNull();
  });
});
