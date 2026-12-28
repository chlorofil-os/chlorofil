/**
 * What `registerCardType` says about a definition it refuses (spec 02-card-types §2.1): each wrong
 * field by its label, in one fixed order.
 */
import { describe, expect, it } from "vitest";
import { type CardTypeDef, registerCardType } from "@/core/registry";

const VIEW = {
  mount: () => ({ update: () => undefined, unmount: () => undefined }),
};

const VALID: CardTypeDef<object> = {
  type: "checked",
  label: "Checked",
  icon: { name: "hash" },
  defaultData: () => ({}),
  isValid: (data): data is object => typeof data === "object" && data !== null,
  acceptsChildren: false,
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
};

const ACTION = { run: () => null };

/** The problems named for the valid definition with `fields` over it. */
function problemsOf(fields: Readonly<Record<string, unknown>>): string {
  try {
    registerCardType({ ...VALID, ...fields })();
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe("definition errors", () => {
  it.each<[string, Readonly<Record<string, unknown>>]>([
    ["label", { label: " " }],
    ["icon", { icon: {} }],
    ["acceptsChildren", { acceptsChildren: ["note", 1] }],
    ["allowedParents", { allowedParents: "note" }],
    ["maxChildren", { maxChildren: 0 }],
    ["maxPerParent", { maxPerParent: 1.5 }],
    ["singleton", { singleton: false }],
    ["readScope", { readScope: { ancestor: 1 } }],
    ["reads", { reads: ["all"] }],
    ["queryOf (reads query)", { reads: ["query"] }],
    ["onWake (not an action of the type)", { onWake: "wake" }],
    ["functions", { functions: { allow: "sum" } }],
    ["rollupFacts", { rollupFacts: "count" }],
    [
      "actions.go.load (a function, single-card actions only)",
      { actions: { go: { ...ACTION, load: true } } },
    ],
    ["leaf (needs acceptsChildren: false)", { leaf: true, acceptsChildren: "any" }],
    ["fields", { fields: false }],
    ["fieldsFor", { fieldsFor: {} }],
    ["childPreview", { childPreview: "icons" }],
    ["commands", { commands: { menu: [{ action: "none" }] } }],
    ["archive", { archive: false }],
    ["locked", { locked: true }],
    ["lockSubtree (needs locked)", { lockSubtree: true }],
    ["privatePaths", { privatePaths: [{ path: "a", level: "owner" }] }],
    ["whileLocked", { actions: { go: { ...ACTION, whileLocked: false } } }],
    ["defaultCapabilities", { defaultCapabilities: { canFly: true } }],
    ["views.thumbnail and views.full", { views: { full: VIEW } }],
    ["summarize", { summarize: undefined }],
    ["defaultData() (not valid)", { defaultData: () => undefined }],
  ])("names %s", (label, fields) => {
    expect(problemsOf(fields)).toBe(`Cannot register card type checked: invalid ${label}`);
  });

  it("lists every problem, in the order of the checks", () => {
    const all = {
      summarize: 1,
      views: {},
      archive: 1,
      fields: 1,
      reads: 1,
      singleton: 1,
      label: 1,
    };
    expect(problemsOf(all)).toBe(
      "Cannot register card type checked: invalid label, singleton, reads, fields, archive, views.thumbnail and views.full, summarize",
    );
  });

  it("accepts the valid definition", () => {
    expect(problemsOf({})).toBe("");
  });
});
