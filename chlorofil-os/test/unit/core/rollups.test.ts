/**
 * Rollups (spec 04-facts-query §1, §7, decisions 148, 152, 163): facts of any JSON reach the
 * parent's `summarize`; a `reads: ["refs"]` type's summary follows a referenced card's summary with
 * no edit in its own subtree (and its ancestors' child summaries follow); a `reads: ["query"]` type
 * gets `env.matches`; `env.now` comes from the summary clock and a summary is recomputed once its
 * `wakeAt` passes; `selectWakeups` lists the wakes earliest first.
 */
import { afterAll, describe, expect, it } from "vitest";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { type CardTypeDef, registerCardType, setSummaryClock } from "@/core/registry";
import {
  selectChildSummaries,
  selectSummary,
  selectVolatile,
  selectWakeups,
} from "@/core/selectors";
import { apply, build, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

let clock = Date.parse("2026-10-14T12:00:00.000Z");
const previous = setSummaryClock(() => new Date(clock));
afterAll(() => {
  setSummaryClock(previous);
});

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

type Bag = Readonly<Record<string, unknown>>;

const base = {
  icon: { name: "box" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  views: { thumbnail: VIEW, full: VIEW },
} as const;

/** Publishes its data as facts, whatever JSON they hold. */
const factsType: CardTypeDef<Bag> = {
  ...base,
  type: "facts",
  label: "Facts",
  acceptsChildren: false,
  summarize: (data) => ({
    text: typeof data["label"] === "string" ? data["label"] : "",
    facts: data as never,
  }),
};

/** Collects its children's fact keys and kinds. */
const collectorType: CardTypeDef<Bag> = {
  ...base,
  type: "collector",
  label: "Collector",
  acceptsChildren: "any",
  summarize: (_data, children) => ({
    text: children
      .flatMap((c) => Object.entries(c.summary.facts ?? {}))
      .map(([k, v]) => `${k}:${Array.isArray(v) ? "array" : v === null ? "null" : typeof v}`)
      .join(","),
  }),
};

/** Shows the text of the card its `target` references (reads refs). */
const mirrorType: CardTypeDef<Bag> = {
  ...base,
  type: "mirror",
  label: "Mirror",
  acceptsChildren: false,
  reads: ["refs"],
  summarize: (data, _children, env) => {
    const target = data["target"];
    const id = isPlainObject(target) && typeof target["ref"] === "string" ? target["ref"] : "";
    const read = env.refs?.get(id);
    return {
      text: read?.state === "ok" ? `sees ${read.card.summary.text ?? ""}` : (read?.state ?? "none"),
    };
  },
};

/** Counts the `facts` cards in its parent's subtree (reads query). */
const counterType: CardTypeDef<Bag> = {
  ...base,
  type: "counter",
  label: "Counter",
  acceptsChildren: false,
  readScope: "parent",
  reads: ["query"],
  queryOf: () => ({ types: ["facts"] }),
  summarize: (_data, _children, env) => ({ text: `${env.matches?.length ?? -1} matches` }),
};

/** Early before `data.at`, late after it, with `wakeAt` = `data.at`. */
const timerType: CardTypeDef<Bag> = {
  ...base,
  type: "timer",
  label: "Timer",
  acceptsChildren: false,
  summarize: (data, _children, env) => {
    const at = String(data["at"]);
    return Date.parse(env.now) < Date.parse(at)
      ? { text: "early", wakeAt: at }
      : { text: `late at ${env.now}` };
  },
};

/** Counts the passed times of `data.times`, with `wakeAt` = the next one. */
const stepsType: CardTypeDef<Bag> = {
  ...base,
  type: "steps",
  label: "Steps",
  acceptsChildren: false,
  summarize: (data, _children, env) => {
    const times = data["times"] as readonly string[];
    const next = times.findIndex((at) => Date.parse(env.now) < Date.parse(at));
    const wakeAt = times[next];
    return wakeAt === undefined
      ? { text: `${times.length} passed` }
      : { text: `${next} passed`, wakeAt };
  },
};

for (const def of [factsType, collectorType, mirrorType, counterType, timerType, stepsType]) {
  registerCardType(def);
}

const add = (id: string, parentId: string, cardType: string, data: Bag) =>
  ({ type: "addChild", id, parentId, cardType, data, stamp: STAMP }) as const;

describe("facts of any JSON (decision 148)", () => {
  it("reach the parent's summarize as they are", () => {
    const state = apply(
      build(),
      add("col", ROOT_ID, "collector", {}),
      add("f", "col", "facts", { s: "x", b: true, o: { k: 1 }, r: { ref: "col" }, n: 2, z: null }),
    );
    expect(selectSummary(state.tree, "col").text).toBe(
      "s:string,b:boolean,o:object,r:object,n:number,z:null",
    );
  });
});

describe("reads refs (decision 152)", () => {
  const state = apply(
    build(["box", ROOT_ID]),
    add("t", ROOT_ID, "facts", { label: "one" }),
    add("m", "box", "mirror", { target: { ref: "t" } }),
  );

  it("follows the referenced card's summary with no change in its own subtree", () => {
    expect(selectSummary(state.tree, "m").text).toBe("sees one");
    const box = selectChildSummaries(state.tree, "box");
    const next = apply(state, { type: "setData", id: "t", data: { label: "two" }, stamp: STAMP });
    expect(next.tree.children[0]).toBe(state.tree.children[0]);
    expect(selectSummary(next.tree, "m").text).toBe("sees two");
    expect(selectChildSummaries(next.tree, "box")).not.toBe(box);
    expect(selectChildSummaries(next.tree, "box")[0]?.summary.text).toBe("sees two");
    expect(selectVolatile(next.tree, ROOT_ID)).toBe(true);
  });

  it("keeps its summary object while the reference reads the same", () => {
    const first = selectSummary(state.tree, "m");
    const other = apply(state, { type: "rename", id: "box", title: "Box", stamp: STAMP });
    expect(selectSummary(other.tree, "m")).toBe(first);
  });

  it("reads missing once the target is gone", () => {
    const gone = apply(state, { type: "delete", id: "t" });
    expect(selectSummary(gone.tree, "m").text).toBe("missing");
  });
});

describe("reads query", () => {
  it("gets the matches of queryOf in its read scope", () => {
    const state = apply(
      build(["p", ROOT_ID]),
      add("q", "p", "counter", {}),
      add("x", "p", "facts", {}),
    );
    expect(selectSummary(state.tree, "q").text).toBe("1 matches");
    const more = apply(state, add("y", "p", "facts", {}));
    expect(selectSummary(more.tree, "q").text).toBe("2 matches");
  });
});

describe("time (decision 163)", () => {
  it("recomputes a summary once its wakeAt passes, with no input change", () => {
    clock = Date.parse("2026-10-14T12:00:00.000Z");
    const state = apply(
      build(["box", ROOT_ID]),
      add("w", "box", "timer", { at: "2026-10-14T12:00:02.000Z" }),
      add("v", ROOT_ID, "timer", { at: "2026-10-14T13:00:00.000Z" }),
    );
    expect(selectSummary(state.tree, "w").text).toBe("early");
    expect(selectWakeups(state.tree)).toEqual([
      { id: "w", at: "2026-10-14T12:00:02.000Z" },
      { id: "v", at: "2026-10-14T13:00:00.000Z" },
    ]);
    clock = Date.parse("2026-10-14T12:00:03.000Z");
    expect(selectSummary(state.tree, "w").text).toBe("late at 2026-10-14T12:00:03.000Z");
    expect(selectChildSummaries(state.tree, "box")[0]?.summary.text).toBe(
      "late at 2026-10-14T12:00:03.000Z",
    );
    expect(selectSummary(state.tree, "v").text).toBe("early");
  });

  it("recomputes a summary at each wakeAt it returns in turn, with no input change", () => {
    clock = Date.parse("2026-10-14T12:00:00.000Z");
    const times = ["2026-10-14T12:00:02.000Z", "2026-10-14T12:00:04.000Z"];
    const state = apply(build(["box", ROOT_ID]), add("s", "box", "steps", { times }));
    expect(selectSummary(state.tree, "s")).toEqual({ text: "0 passed", wakeAt: times[0] });
    expect(selectWakeups(state.tree)).toEqual([{ id: "s", at: times[0] }]);
    clock = Date.parse("2026-10-14T12:00:03.000Z");
    expect(selectChildSummaries(state.tree, "box")[0]?.summary).toEqual({
      text: "1 passed",
      wakeAt: times[1],
    });
    clock = Date.parse("2026-10-14T12:00:05.000Z");
    expect(selectChildSummaries(state.tree, "box")[0]?.summary).toEqual({ text: "2 passed" });
  });
});
