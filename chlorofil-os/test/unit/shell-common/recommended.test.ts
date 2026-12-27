/** Recommended actions (DS §3.9): which ones a full view's context gives. */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type CardView,
  contextBuilderFor,
  type FullContext,
  type RecommendedAction,
  registerCardType,
  ROOT_ID,
} from "@/core";
import { recommendedOf } from "@/shell-common/recommended";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const view: CardView<never> = {
  mount: () => ({ update: () => undefined, unmount: () => undefined }),
};
const suggestion: RecommendedAction = {
  label: "Suggested",
  icon: { name: "plus" },
  onClick: () => undefined,
};

let off: (() => void) | undefined;
afterEach(() => off?.());

/**
 * The full context of a card "a" holding `{ ok }`, made while its type took any data; the type now
 * accepts only `{ ok: true }`.
 */
function contextOf(ok: boolean, recommendedActions: () => RecommendedAction[]): FullContext {
  const register = (accepts: (value: boolean) => boolean) =>
    registerCardType<{ ok: boolean }>({
      type: "strict",
      label: "Strict",
      icon: { name: "file-text" },
      defaultData: () => ({ ok: accepts(ok) ? ok : true }),
      isValid: (d): d is { ok: boolean } =>
        typeof d === "object" && d !== null && "ok" in d && accepts(d.ok === true),
      acceptsChildren: "any",
      summarize: () => ({ text: "" }),
      recommendedActions,
      views: { thumbnail: view, full: view },
    });
  const loose = register(() => true);
  const state = build(["a", ROOT_ID, "strict"]);
  loose();
  off = register((value) => value);
  const { store, registry } = harness(state);
  const host = {
    store,
    registry,
    mountLayout: () => ({ unmount: () => undefined }),
    mountChildIcons: () => ({ unmount: () => undefined }),
  };
  const ctx = contextBuilderFor(host, "a", "full").build(store.getState());
  if (!ctx) throw new Error("no context for a");
  return ctx;
}

describe("recommendedOf", () => {
  it("gives the type's actions on data it accepts", () => {
    const actions = vi.fn(() => [suggestion]);
    expect(recommendedOf(contextOf(true, actions), DEFAULT_SHELL_STRINGS)).toEqual([suggestion]);
  });

  it("gives none on invalid data, and never hands it to the type", () => {
    const actions = vi.fn(() => [suggestion]);
    expect(recommendedOf(contextOf(false, actions), DEFAULT_SHELL_STRINGS)).toEqual([]);
    expect(actions).not.toHaveBeenCalled();
  });
});
