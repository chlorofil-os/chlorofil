/**
 * JSON values and the JSON Schema subset validator (spec 07-commands §10). Own implementation, no
 * library: tool schemas are small and flat. Dialect: 2020-12 keywords only. A schema using any
 * other keyword (including `$ref`) is rejected when a tool registers (`checkSchema`), so a schema
 * never promises a check this validator does not make.
 */

export type JsonPrimitive = string | number | boolean | null;
/** One self-referencing alias: `Record<string, JsonValue>` cannot express the recursion. */
export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };
export type JsonObject = Exclude<JsonValue, JsonPrimitive | readonly JsonValue[]>;

export type SchemaType = "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";
export type SchemaFormat = "uuid" | "date" | "date-time" | "uri" | "email";

export interface JsonSchema {
  readonly type?: SchemaType | readonly SchemaType[];
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
  readonly items?: JsonSchema;
  readonly enum?: readonly JsonValue[];
  readonly const?: JsonValue;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly format?: SchemaFormat;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly uniqueItems?: boolean;
  readonly oneOf?: readonly JsonSchema[];
  readonly description?: string;
  readonly title?: string;
  /** Documentation only; never applied. */
  readonly default?: JsonValue;
}

/** A tool's input schema: an object at the top level (spec 07-commands §2). */
export type ObjectSchema = JsonSchema & {
  readonly type: "object";
  readonly properties: Readonly<Record<string, JsonSchema>>;
};

export interface SchemaError {
  /** JSON Pointer (RFC 6901) into the validated value; "" = the value. */
  readonly pointer: string;
  readonly message: string;
}

/* -------------------------------------------------------------------------- */
/* Static type of a schema                                                    */
/* -------------------------------------------------------------------------- */

type TypeOfName<T> = T extends "string"
  ? string
  : T extends "number" | "integer"
    ? number
    : T extends "boolean"
      ? boolean
      : T extends "null"
        ? null
        : T extends "array"
          ? readonly JsonValue[]
          : T extends "object"
            ? JsonObject
            : never;

type ObjectFrom<P, R> = {
  readonly [K in keyof P as K extends R ? K : never]: FromSchema<P[K]>;
} & {
  readonly [K in keyof P as K extends R ? never : K]?: FromSchema<P[K]>;
};

/**
 * The TypeScript type a value has once it passed `conforms(schema, value)`. Covers the keywords
 * that shape a value (`const`, `enum`, `oneOf`, `type`, `properties` + `required`, `items`);
 * the rest only narrow within that type.
 */
export type FromSchema<S> = S extends { readonly const: infer C }
  ? C
  : S extends { readonly enum: readonly (infer E)[] }
    ? E
    : S extends { readonly oneOf: readonly (infer B)[] }
      ? FromSchema<B>
      : S extends { readonly type: "object"; readonly properties: infer P }
        ? ObjectFrom<P, S extends { readonly required: readonly (infer R)[] } ? R : never>
        : S extends { readonly type: "array"; readonly items: infer I }
          ? readonly FromSchema<I>[]
          : S extends { readonly type: infer T }
            ? T extends readonly (infer U)[]
              ? TypeOfName<U>
              : TypeOfName<T>
            : JsonValue;

/* -------------------------------------------------------------------------- */
/* Registration check                                                         */
/* -------------------------------------------------------------------------- */

const ONE_OF_BRANCH_KEYWORDS = new Set<string>(["const", "type", "description", "title"]);
const TYPES = new Set<string>([
  "object",
  "array",
  "string",
  "number",
  "integer",
  "boolean",
  "null",
]);
const FORMATS: Record<SchemaFormat, RegExp> = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  date: /^\d{4}-\d{2}-\d{2}$/,
  "date-time": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i,
  uri: /^[a-z][a-z0-9+.-]*:\S+$/i,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
};

/** Checks one keyword's value at `at` (a pointer into the schema); returns its problems. */
type KeywordCheck = (value: unknown, at: string) => string[];

const problem = (ok: boolean, text: string): string[] => (ok ? [] : [text]);
const isString = (value: unknown): value is string => typeof value === "string";
const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isCount = (value: unknown) => isNumber(value) && Number.isInteger(value) && value >= 0;

const count: KeywordCheck = (v, at) => problem(isCount(v), `${at} must be an integer ≥ 0`);
const number: KeywordCheck = (v, at) => problem(isNumber(v), `${at} must be a number`);
const string: KeywordCheck = (v, at) => problem(isString(v), `${at} must be a string`);
const boolean: KeywordCheck = (v, at) => problem(isBoolean(v), `${at} must be a boolean`);
const json: KeywordCheck = (v, at) => problem(isJsonValue(v), `${at} must be a JSON value`);

/**
 * The 2020-12 subset (spec 07-commands §10): every supported keyword and the check of its value.
 */
const KEYWORDS: Readonly<Record<string, KeywordCheck>> = {
  type: (v, at) => {
    const names: readonly unknown[] = Array.isArray(v) ? v : [v];
    if (names.length === 0) return [`${at} must name at least one type`];
    return names.flatMap((name) =>
      problem(isString(name) && TYPES.has(name), `${at}: unknown type ${JSON.stringify(name)}`),
    );
  },
  properties: (v, at) =>
    isPlainObject(v)
      ? Object.entries(v).flatMap(([name, sub]) => checkSchema(sub, `${at}/${escapePointer(name)}`))
      : [`${at} must be an object`],
  required: (v, at) =>
    problem(
      Array.isArray(v) && v.every(isString) && new Set(v).size === v.length,
      `${at} must be an array of distinct strings`,
    ),
  additionalProperties: boolean,
  items: (v, at) => checkSchema(v, at),
  enum: (v, at) =>
    problem(
      Array.isArray(v) && v.length > 0 && v.every(isJsonValue),
      `${at} must be a non-empty array of JSON values`,
    ),
  const: json,
  minLength: count,
  maxLength: count,
  pattern: (v, at) => problem(isString(v) && compile(v) !== null, `${at} does not compile`),
  format: (v, at) =>
    problem(isString(v) && Object.hasOwn(FORMATS, v), `${at}: unknown format ${JSON.stringify(v)}`),
  minimum: number,
  maximum: number,
  minItems: count,
  maxItems: count,
  uniqueItems: boolean,
  oneOf: (v, at) => {
    if (!Array.isArray(v) || v.length === 0) return [`${at} must be a non-empty array`];
    return v.flatMap((branch: unknown, i) => {
      const branchAt = `${at}/${i}`;
      const extra = isPlainObject(branch)
        ? Object.keys(branch).some((k) => !ONE_OF_BRANCH_KEYWORDS.has(k))
        : false;
      return [
        ...problem(!extra, `${branchAt}: only const/type branches are supported`),
        ...checkSchema(branch, branchAt),
      ];
    });
  },
  description: string,
  title: string,
  default: json,
};

/**
 * Problems with a schema itself: keywords outside the subset, keyword values of the wrong kind
 * (e.g. a non-boolean `additionalProperties`, a negative `minLength`), `oneOf` branches other than
 * `const` / `type`, unknown types or formats, patterns that do not compile. Empty = usable.
 * Takes `unknown` because a schema may come from untyped code (plugins, the console).
 */
export function checkSchema(schema: unknown, at = "#"): string[] {
  if (!isPlainObject(schema)) return [`${at} is not an object`];
  return Object.entries(schema).flatMap(([key, value]) => {
    const keyword = Object.hasOwn(KEYWORDS, key) ? KEYWORDS[key] : undefined;
    return keyword ? keyword(value, `${at}/${key}`) : [`${at}: keyword "${key}" is not supported`];
  });
}

/** The value kinds a runtime field takes (spec 02-card-types §2.6, 03-views §3.4). */
export type FieldKind = "string" | "number" | "integer" | "boolean";

/** One runtime field of a field schema, as forms and table columns render it. */
export interface FieldDef {
  readonly name: string;
  /** The schema's `title`, else the name. */
  readonly label: string;
  readonly kind: FieldKind;
  readonly schema: JsonSchema;
  readonly required: boolean;
  /** An `enum` of primitives: a select. */
  readonly options?: readonly (string | number | boolean)[];
}

const FIELD_KINDS: ReadonlySet<string> = new Set(["string", "number", "integer", "boolean"]);

/**
 * Problems with a runtime field schema (spec 02-card-types §2.6, decision 166): it must be a schema
 * of the subset (`checkSchema`) of `type: "object"` with `properties`, each property one primitive
 * `type` (string, number, integer, boolean), optionally with an `enum` of that type. Empty =
 * usable. A schema from `fieldsFor` is checked when read, since it may depend on data.
 */
export function fieldSchemaProblems(schema: unknown): string[] {
  const problems = checkSchema(schema);
  if (problems.length > 0) return problems;
  if (
    !isPlainObject(schema) ||
    schema["type"] !== "object" ||
    !isPlainObject(schema["properties"])
  ) {
    return ["# must be an object schema with properties"];
  }
  return Object.entries(schema["properties"]).flatMap(([name, sub]) => {
    const type = isPlainObject(sub) ? sub["type"] : undefined;
    return typeof type === "string" && FIELD_KINDS.has(type)
      ? []
      : [
          `#/properties/${escapePointer(name)} must have one type of string, number, integer, boolean`,
        ];
  });
}

/** The fields of a usable field schema (`fieldSchemaProblems` empty), in property order. */
export function fieldsOfSchema(schema: ObjectSchema): FieldDef[] {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties).flatMap(([name, sub]): FieldDef[] => {
    const { type } = sub;
    if (typeof type !== "string" || !FIELD_KINDS.has(type)) return [];
    const options = sub.enum?.filter(
      (v): v is string | number | boolean =>
        typeof v === "string" || typeof v === "number" || typeof v === "boolean",
    );
    return [
      {
        name,
        label: sub.title ?? name,
        kind: type as FieldKind,
        schema: sub,
        required: required.has(name),
        ...(options && options.length > 0 ? { options } : {}),
      },
    ];
  });
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

const MAX_ERRORS = 5;

/**
 * Validates `value` against `schema`; pushes at most 5 errors into `errors`. A type guard, so a
 * caller that passed gets the schema's static type without a cast.
 */
export function conforms<S extends JsonSchema>(
  schema: S,
  value: unknown,
  errors: SchemaError[] = [],
): value is FromSchema<S> & JsonValue {
  const before = errors.length;
  check(schema, value, "", errors);
  return errors.length === before;
}

/** The first 5 errors of `value` against `schema`; empty when it conforms. */
export function validate(schema: JsonSchema, value: unknown): SchemaError[] {
  const errors: SchemaError[] = [];
  check(schema, value, "", errors);
  return errors;
}

function check(schema: JsonSchema, value: unknown, pointer: string, errors: SchemaError[]): void {
  const fail = (message: string) => {
    if (errors.length < MAX_ERRORS) errors.push({ pointer, message });
  };
  if (schema.const !== undefined && !jsonEqual(value, schema.const)) {
    fail(`must be ${JSON.stringify(schema.const)}`);
    return;
  }
  if (schema.enum && !schema.enum.some((option) => jsonEqual(value, option))) {
    fail(`must be one of ${schema.enum.map((o) => JSON.stringify(o)).join(", ")}`);
    return;
  }
  if (schema.type !== undefined) {
    const types: readonly SchemaType[] =
      typeof schema.type === "string" ? [schema.type] : schema.type;
    if (!types.some((t) => hasType(value, t))) {
      fail(`must be ${types.join(" or ")}`);
      return;
    }
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((branch) => validate(branch, value).length === 0).length;
    if (matches !== 1) fail(`must match exactly one of ${schema.oneOf.length} alternatives`);
  }

  if (typeof value === "string") checkString(schema, value, fail);
  else if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) fail(`must be ≥ ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) fail(`must be ≤ ${schema.maximum}`);
  } else if (Array.isArray(value)) {
    checkArray(schema, value, pointer, errors, fail);
  } else if (isPlainObject(value)) {
    checkObject(schema, value, pointer, errors, fail);
  }
}

/** Lengths count code points, as JSON Schema does, not UTF-16 units. */
function checkString(schema: JsonSchema, value: string, fail: (message: string) => void): void {
  const length = value.length - (value.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0);
  if (schema.minLength !== undefined && length < schema.minLength) {
    fail(`must have at least ${schema.minLength} characters`);
  }
  if (schema.maxLength !== undefined && length > schema.maxLength) {
    fail(`must have at most ${schema.maxLength} characters`);
  }
  if (schema.pattern !== undefined && !compile(schema.pattern)?.test(value)) {
    fail(`must match ${schema.pattern}`);
  }
  if (schema.format !== undefined && !FORMATS[schema.format].test(value)) {
    fail(`must be a ${schema.format}`);
  }
}

function checkArray(
  schema: JsonSchema,
  value: readonly unknown[],
  pointer: string,
  errors: SchemaError[],
  fail: (message: string) => void,
): void {
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    fail(`must have at least ${schema.minItems} items`);
  }
  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    fail(`must have at most ${schema.maxItems} items`);
  }
  if (schema.uniqueItems && value.some((a, i) => value.slice(i + 1).some((b) => jsonEqual(a, b)))) {
    fail("must not contain duplicates");
  }
  const { items } = schema;
  if (items) value.forEach((item, i) => check(items, item, `${pointer}/${i}`, errors));
}

/**
 * Own properties only: `required: ["toString"]` must not pass on `{}`, nor `constructor` count
 * as declared under `additionalProperties: false`.
 */
function checkObject(
  schema: JsonSchema,
  value: Readonly<Record<string, unknown>>,
  pointer: string,
  errors: SchemaError[],
  fail: (message: string) => void,
): void {
  for (const name of schema.required ?? []) {
    if (!Object.hasOwn(value, name)) fail(`is missing required property "${name}"`);
  }
  const { properties = {} } = schema;
  for (const [name, item] of Object.entries(value)) {
    const at = `${pointer}/${escapePointer(name)}`;
    const sub = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (sub) check(sub, item, at, errors);
    else if (schema.additionalProperties === false && errors.length < MAX_ERRORS) {
      errors.push({ pointer: at, message: "is not allowed" });
    }
  }
}

function hasType(value: unknown, type: SchemaType): boolean {
  switch (type) {
    case "null":
      return value === null;
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return Number.isInteger(value);
    case "array":
      return Array.isArray(value);
    case "object":
      return isPlainObject(value);
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

export function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `value[key]` when `value` is a plain object and that field is a string, else undefined. */
export function stringProp(value: unknown, key: string): string | undefined {
  if (!isPlainObject(value)) return undefined;
  const field = value[key];
  return typeof field === "string" ? field : undefined;
}

/** `text` as JSON; undefined when it is not. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * `value` with every part `replace` answers for replaced (undefined: look inside it); the same
 * object when nothing was.
 */
export function mapJson(value: unknown, replace: (part: unknown) => unknown): unknown {
  const replaced = replace(value);
  if (replaced !== undefined) return replaced;
  if (Array.isArray(value)) {
    const items = value.map((item: unknown) => mapJson(item, replace));
    return items.every((item, i) => item === value[i]) ? value : items;
  }
  if (!isPlainObject(value)) return value;
  let out: Record<string, unknown> | undefined;
  for (const [key, item] of Object.entries(value)) {
    const next = mapJson(item, replace);
    if (next !== item) (out ??= { ...value })[key] = next;
  }
  return out ?? value;
}

/** Structural equality of JSON values (key order ignored). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => jsonEqual(item, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && jsonEqual(a[key], b[key]))
    );
  }
  return false;
}

/** Narrows parsed or console-supplied data to a JSON value (no functions, `undefined`, NaN…). */
export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  return isPlainObject(value) && Object.values(value).every(isJsonValue);
}

function escapePointer(token: string): string {
  return token.replace(/~/g, "~0").replace(/\//g, "~1");
}

const patterns = new Map<string, RegExp | null>();

function compile(pattern: string): RegExp | null {
  let compiled = patterns.get(pattern);
  if (compiled === undefined) {
    try {
      compiled = new RegExp(pattern, "u");
    } catch {
      compiled = null;
    }
    patterns.set(pattern, compiled);
  }
  return compiled;
}
