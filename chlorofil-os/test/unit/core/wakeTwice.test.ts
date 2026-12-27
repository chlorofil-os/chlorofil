/**
 * The wake timer over a summary with a later `wakeAt` once the first has passed (spec
 * 04-facts-query §7): each is recomputed at the first tick at or after it, with no edit between.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startWakeTimer } from "@/core/browser/wake";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { type CardTypeDef, registerCardType, setSummaryClock } from "@/core/registry";
import { selectSummary, selectWakeups } from "@/core/selectors";
import { build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const START = "2026-10-14T12:00:00.000Z";
const DUE = "2026-10-14T12:01:00.000Z";
const LATE = "2026-10-14T12:02:00.000Z";
const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

/** "open", "due" from `DUE` on, "late" from `LATE` on. */
const slaType: CardTypeDef<Readonly<Record<string, unknown>>> = {
  type: "sla",
  label: "SLA",
  icon: { name: "box" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: false,
  summarize: (_data, _children, env) => {
    if (env.now < DUE) return { text: "open", wakeAt: DUE };
    return env.now < LATE ? { text: "due", wakeAt: LATE } : { text: "late" };
  },
  views: { thumbnail: VIEW, full: VIEW },
};
registerCardType(slaType);

let previous: () => Date;
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse(START) });
  previous = setSummaryClock(() => new Date());
});
afterEach(() => {
  setSummaryClock(previous);
  vi.useRealTimers();
});

describe("a summary with two wakes", () => {
  it("lists the second once the first has passed", () => {
    const { tree } = build(["s", ROOT_ID, "sla"]);
    expect(selectWakeups(tree)).toEqual([{ id: "s", at: DUE }]);
    vi.setSystemTime(Date.parse(DUE));
    expect(selectWakeups(tree)).toEqual([{ id: "s", at: LATE }]);
    vi.setSystemTime(Date.parse(LATE));
    expect(selectWakeups(tree)).toEqual([]);
  });

  it("ticks at both", async () => {
    const { store, registry } = harness(build(["s", ROOT_ID, "sla"]));
    const seen: (string | undefined)[] = [];
    const stop = startWakeTimer(store, registry);
    store.subscribe((state) => seen.push(selectSummary(state.tree, "s").text));
    await vi.advanceTimersByTimeAsync(61_000);
    expect(seen).toEqual(["due"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toEqual(["due", "late"]);
    stop();
  });
});
