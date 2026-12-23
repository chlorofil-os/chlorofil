/**
 * The link type's summary (spec 04-facts-query §6, decision 295): its target as a `CardRef` fact,
 * so a parent's view can read the target, and nothing a container would sum.
 */
import { describe, expect, it } from "vitest";
import { linkType } from "@/builtins/link";
import { LINK_TARGET_FACT } from "@/core";

describe("link summary", () => {
  const env = { now: "2026-12-23T00:00:00.000Z" };

  it("carries the target as a CardRef fact", () => {
    const summary = linkType.summarize({ target: { ref: "song-1" } }, [], env);
    expect(summary.facts).toEqual({ [LINK_TARGET_FACT]: { ref: "song-1" } });
    expect(summary.status).toEqual({ label: "Link", tone: "info" });
  });

  it("follows a retarget", () => {
    const before = linkType.summarize({ target: { ref: "a" } }, [], env);
    const after = linkType.summarize({ target: { ref: "b" } }, [], env);
    expect(before.facts?.[LINK_TARGET_FACT]).toEqual({ ref: "a" });
    expect(after.facts?.[LINK_TARGET_FACT]).toEqual({ ref: "b" });
  });

  it("holds no number a container would sum", () => {
    const { facts = {} } = linkType.summarize({ target: { ref: "x" } }, [], env);
    expect(Object.values(facts).some((value) => typeof value === "number")).toBe(false);
  });
});
