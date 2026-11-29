/**
 * The JSON Schema subset (spec 07-commands §10): schema checks, validation with JSON Pointer
 * errors, and the JSON helpers `jsonEqual` and `isJsonValue`.
 */
import { describe, expect, it } from "vitest";
import {
  checkSchema,
  conforms,
  fieldSchemaProblems,
  fieldsOfSchema,
  isJsonValue,
  type JsonSchema,
  jsonEqual,
  validate,
} from "@/core/jsonSchema";

const CARD: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    title: { type: "string", minLength: 1, maxLength: 3 },
    count: { type: "integer", minimum: 0, maximum: 9 },
    tags: { type: "array", items: { type: "string" }, uniqueItems: true, maxItems: 2 },
    kind: { enum: ["a", "b"] },
  },
  required: ["title"],
  additionalProperties: false,
};

describe("validate (spec 07-commands §10)", () => {
  it("accepts a conforming value", () => {
    const value = { id: "123e4567-e89b-12d3-a456-426614174000", title: "abc", count: 3 };
    expect(validate(CARD, value)).toEqual([]);
    expect(conforms(CARD, value)).toBe(true);
  });

  it("reports each problem at its JSON Pointer", () => {
    expect(validate(CARD, { title: "", count: 1.5, tags: ["x", "x"], extra: 1 })).toEqual([
      { pointer: "/title", message: "must have at least 1 characters" },
      { pointer: "/count", message: "must be integer" },
      { pointer: "/tags", message: "must not contain duplicates" },
      { pointer: "/extra", message: "is not allowed" },
    ]);
  });

  it("reports a missing required property and stops at 5 errors", () => {
    expect(validate(CARD, {})).toEqual([
      { pointer: "", message: 'is missing required property "title"' },
    ]);
    const many = { title: "a", a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };
    expect(validate(CARD, many)).toHaveLength(5);
  });

  it("counts string length in code points", () => {
    expect(validate({ type: "string", maxLength: 2 }, "😀😀")).toEqual([]);
    expect(validate({ type: "string", maxLength: 1 }, "😀😀")).toHaveLength(1);
  });

  it("checks own properties only", () => {
    expect(validate({ type: "object", required: ["toString"] }, {})).toHaveLength(1);
  });

  it("escapes `~` and `/` in pointers", () => {
    const schema: JsonSchema = { type: "object", additionalProperties: false };
    expect(validate(schema, { "a/b~c": 1 })).toEqual([
      { pointer: "/a~1b~0c", message: "is not allowed" },
    ]);
  });

  it("needs exactly one `oneOf` branch to match", () => {
    const schema: JsonSchema = { oneOf: [{ type: "string" }, { const: "x" }] };
    expect(validate(schema, 1)).toHaveLength(1);
    expect(validate(schema, "y")).toEqual([]);
    expect(validate(schema, "x")).toEqual([
      { pointer: "", message: "must match exactly one of 2 alternatives" },
    ]);
  });

  it("refuses non-finite numbers and checks enum and const by value", () => {
    expect(validate({ type: "number" }, Number.NaN)).toHaveLength(1);
    expect(validate({ const: { a: [1] } }, { a: [1] })).toEqual([]);
    expect(validate(CARD, { title: "a", kind: "c" })).toEqual([
      { pointer: "/kind", message: 'must be one of "a", "b"' },
    ]);
  });
});

describe("checkSchema (spec 07-commands §10)", () => {
  it("accepts the subset", () => {
    expect(checkSchema(CARD)).toEqual([]);
  });

  it("names unsupported keywords, wrong keyword values and patterns that do not compile", () => {
    expect(checkSchema({ type: "string", allOf: [] })).toEqual([
      '#: keyword "allOf" is not supported',
    ]);
    expect(checkSchema({ minLength: -1 })).toHaveLength(1);
    expect(checkSchema({ pattern: "(" })).toEqual(["#/pattern does not compile"]);
    expect(checkSchema({ format: "ipv4" })).toEqual(['#/format: unknown format "ipv4"']);
    expect(checkSchema({ properties: { a: { minimum: "1" } } })).toHaveLength(1);
  });

  it("allows only const and type in oneOf branches", () => {
    expect(checkSchema({ oneOf: [{ const: 1 }, { type: "string" }] })).toEqual([]);
    expect(checkSchema({ oneOf: [{ type: "string", minLength: 1 }] })).toEqual([
      "#/oneOf/0: only const/type branches are supported",
    ]);
  });
});

describe("JSON helpers", () => {
  it("jsonEqual ignores key order and compares arrays in order", () => {
    expect(jsonEqual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(jsonEqual([1, 2], [2, 1])).toBe(false);
    expect(jsonEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });

  it("isJsonValue refuses what JSON cannot carry", () => {
    expect(isJsonValue({ a: [1, "x", null, true] })).toBe(true);
    expect(isJsonValue({ a: undefined })).toBe(false);
    expect(isJsonValue([Number.POSITIVE_INFINITY])).toBe(false);
    expect(isJsonValue(() => 1)).toBe(false);
  });
});

describe("runtime field schemas (spec 02-card-types §2.6, decision 166)", () => {
  const FIELDS = {
    type: "object",
    properties: {
      status: { type: "string", title: "Status", enum: ["open", "done"] },
      points: { type: "integer", minimum: 0 },
      urgent: { type: "boolean" },
      due: { type: "string", format: "date" },
    },
    required: ["status"],
  } as const;

  it("accepts an object schema of primitive fields", () => {
    expect(fieldSchemaProblems(FIELDS)).toEqual([]);
  });

  it("refuses a non-object schema, a field without one primitive type, and keywords outside the subset", () => {
    expect(fieldSchemaProblems({ type: "string" })).not.toEqual([]);
    expect(
      fieldSchemaProblems({ type: "object", properties: { tags: { type: "array" } } }),
    ).not.toEqual([]);
    expect(
      fieldSchemaProblems({ type: "object", properties: { a: { type: "string", $ref: "#" } } }),
    ).not.toEqual([]);
  });

  it("lists the fields in order with label, kind, required and options", () => {
    const fields = fieldsOfSchema(FIELDS);
    expect(fields.map((f) => [f.name, f.label, f.kind, f.required])).toEqual([
      ["status", "Status", "string", true],
      ["points", "points", "integer", false],
      ["urgent", "urgent", "boolean", false],
      ["due", "due", "string", false],
    ]);
    expect(fields[0]?.options).toEqual(["open", "done"]);
  });
});
