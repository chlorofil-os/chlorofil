/**
 * Runtime field forms (spec 02-card-types §2.6, 03-views §3.4, decision 166) as every shell draws
 * them: the fields the parent's `fieldsFor` gives a card, one control each by JSON Schema type
 * (select, checkbox, number, text), their current values in `data.fields`, a typed input's value
 * and the one `workspace.card.setData` call a save makes. Framework-free.
 */
import {
  cardFieldSchema,
  type CardId,
  type CardNode,
  type FieldDef,
  fieldsOfSchema,
  type JsonObject,
  type JsonValue,
  selectNode,
  validate,
} from "@/core";
import { runtimeField, textOf, withField } from "./layouts";
import { fill, type ShellStrings } from "./strings";

/** One control of the form: its field, the control kind and the value it starts with. */
export interface FieldControl {
  readonly field: FieldDef;
  readonly control: "select" | "checkbox" | "number" | "text" | "date";
  /** As the control shows it: a string (select: the option's index), or a checkbox's state. */
  readonly value: string | boolean;
}

/** The form of card `id` (spec 03-views §3.4), or undefined while no schema applies to it. */
export function fieldForm(tree: CardNode, id: CardId): readonly FieldControl[] | undefined {
  const node = selectNode(tree, id);
  const schema = cardFieldSchema(tree, id);
  if (!node || !schema) return undefined;
  return fieldsOfSchema(schema).map((field) => {
    const current = runtimeField(node, field.name);
    if (field.options) {
      const at = current === undefined ? -1 : field.options.findIndex((o) => o === current);
      return { field, control: "select", value: at === -1 ? "" : String(at) };
    }
    if (field.kind === "boolean") return { field, control: "checkbox", value: current === true };
    const control =
      field.kind === "string" && field.schema.format === "date"
        ? "date"
        : field.kind === "string"
          ? "text"
          : "number";
    return { field, control, value: textOf(current) };
  });
}

/**
 * A control's input as the field's value (undefined = unset, an empty optional field), or the
 * message why it is not one (the schema check, spec 03-views §3.4), worded by `strings`
 * (`fieldMissing`, `fieldNotNumber`, `fieldProblem`).
 */
export function parseFieldInput(
  control: FieldControl,
  raw: string | boolean,
  strings: ShellStrings,
): { readonly value: JsonValue | undefined } | { readonly message: string } {
  const { field } = control;
  const { label } = field;
  let value: JsonValue | undefined;
  if (typeof raw === "boolean") value = raw;
  else if (field.options) value = raw === "" ? undefined : field.options[Number(raw)];
  else if (raw.trim() === "") value = undefined;
  else if (field.kind === "number" || field.kind === "integer") {
    const n = Number(raw);
    if (!Number.isFinite(n)) return { message: fill(strings.fieldNotNumber, { label }) };
    value = n;
  } else value = raw;
  if (value === undefined) {
    return field.required ? { message: fill(strings.fieldMissing, { label }) } : { value };
  }
  const [problem] = validate(field.schema, value);
  return problem
    ? { message: fill(strings.fieldProblem, { label, problem: problem.message }) }
    : { value };
}

/** The `workspace.card.setData` arguments that write `values` into `node`'s `data.fields`. */
export function fieldsCall(
  node: CardNode,
  values: Readonly<Record<string, JsonValue | undefined>>,
): { readonly tool: string; readonly args: JsonObject } {
  let data: JsonValue = (node.data ?? {}) as JsonValue;
  for (const [name, value] of Object.entries(values)) data = withField(data, name, value);
  return { tool: "workspace.card.setData", args: { cardId: node.id, data } };
}
