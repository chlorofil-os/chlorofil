/**
 * What core hands a type's own functions (spec 02-card-types §2.1): data with its private paths
 * removed, in every one, so a private field reaches no assistant context, search text, path
 * context, child form, preview or query.
 */
import { describe, expect, it } from "vitest";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { selectLineage } from "@/core/pathContext";
import { queryMatches } from "@/core/query";
import { type CardTypeDef, describeText, registerCardType } from "@/core/registry";
import { childPreviewOf, fieldSchemasOf } from "@/core/rules";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

/** The data each function of `vault` got last. */
const got: Record<string, unknown> = {};

const vaultType: CardTypeDef<Readonly<Record<string, unknown>>> = {
  type: "vault",
  label: "Vault",
  icon: { name: "box" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: "any",
  privatePaths: [{ path: "/secret", level: "owner" }],
  reads: ["query"],
  summarize: () => ({}),
  describe: (data) => {
    got["describe"] = data;
    return JSON.stringify(data);
  },
  provideContext: (data) => {
    got["provideContext"] = data;
    return null;
  },
  childPreview: (data) => {
    got["childPreview"] = data;
    return "icons";
  },
  fieldsFor: (data) => {
    got["fieldsFor"] = data;
    return {};
  },
  queryOf: (data) => {
    got["queryOf"] = data;
    return {};
  },
  views: { thumbnail: VIEW, full: VIEW },
};
registerCardType(vaultType);

const state = apply(build(["v", ROOT_ID, "vault"]), {
  type: "setData",
  id: "v",
  data: { open: 1, secret: "s3" },
  stamp: STAMP,
});

describe("a type's functions and its private paths", () => {
  it.each([
    ["describe", () => describeText(card(state, "v"))],
    ["provideContext", () => selectLineage(state, "v")],
    ["childPreview", () => childPreviewOf(card(state, "v"))],
    ["fieldsFor", () => fieldSchemasOf(card(state, "v"))],
    ["queryOf", () => queryMatches(state.tree, "v")],
  ])("%s gets the data without them", (name, run) => {
    run();
    expect(got[name]).toEqual({ open: 1 });
  });
});
