import { useId, useState } from "react";
import { selectNode, selectReadOnly } from "@/core";
import { useCommandRegistry, useWorkspace, useWorkspaceTree } from "@/bindings/react";
import { type FieldControl, fieldForm, fieldsCall, parseFieldInput } from "@/shell-common/fields";
import { textOf } from "@/shell-common/layouts";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { DEFAULT_SHELL_STRINGS, resultText, type ShellStrings } from "@/shell-common/strings";
import { cn } from "@/lib/cn";

/**
 * The generic form of a card's runtime fields (spec 03-views §3.4, decision 166), what
 * `ctx.mountFields` and the Settings dialog render: one control per field of the parent's
 * `fieldsFor` schema by JSON Schema type (select for an enum, checkbox, number, date, text). A
 * change commits that field (select, checkbox and date at once, text and number on Enter or
 * blur): checked against the schema first (`aria-invalid` with the message), then one
 * `workspace.card.setData` writing `data.fields`; a refusal shows under the field. The controls are
 * disabled on a card the caller may only view.
 */
export function FieldsForm({
  cardId,
  strings = DEFAULT_SHELL_STRINGS,
}: {
  cardId: string;
  strings?: ShellStrings;
}) {
  const tree = useWorkspaceTree();
  const readOnly = useWorkspace((state) => selectReadOnly(state, cardId));
  const form = fieldForm(tree, cardId);
  const headingId = useId();
  if (!form || form.length === 0) return null;
  return (
    <section aria-labelledby={headingId} data-fields-form={cardId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-sm font-semibold text-foreground">
        {strings.fieldsHeading}
      </h3>
      {form.map((control) => (
        <FieldRow
          key={control.field.name}
          cardId={cardId}
          control={control}
          readOnly={readOnly}
          strings={strings}
        />
      ))}
    </section>
  );
}

function FieldRow({
  cardId,
  control,
  readOnly,
  strings,
}: {
  cardId: string;
  control: FieldControl;
  readOnly: boolean;
  strings: ShellStrings;
}) {
  const registry = useCommandRegistry();
  const node = useWorkspace((state) => selectNode(state.tree, cardId));
  const id = useId();
  const [draft, setDraft] = useState<string | boolean | null>(null);
  const [message, setMessage] = useState("");
  const { field } = control;
  const value = draft ?? control.value;
  const commit = (raw: string | boolean) => {
    setDraft(null);
    if (!node) return;
    const parsed = parseFieldInput(control, raw, strings);
    if ("message" in parsed) {
      setDraft(raw);
      setMessage(parsed.message);
      return;
    }
    const call = fieldsCall(node, { [field.name]: parsed.value });
    void registry.callTool(call.tool, call.args, "ui").then((result) => {
      setMessage(result.isError ? (resultText(strings, result) ?? "") : "");
      if (result.isError) setDraft(raw);
    });
  };
  const describedBy = message ? `${id}-message` : undefined;
  const common = {
    id,
    disabled: readOnly,
    "data-field": field.name,
    "aria-invalid": message ? true : undefined,
    "aria-describedby": describedBy,
  } as const;
  return (
    <div className="flex flex-col gap-1">
      {control.control === "checkbox" ? (
        <label htmlFor={id} className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            className={fieldCheckbox}
            checked={value === true}
            onChange={(e) => commit(e.currentTarget.checked)}
            {...common}
          />
          {field.label}
        </label>
      ) : (
        <>
          <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
            {field.label}
          </label>
          {control.control === "select" ? (
            <select
              className={cn(fieldSelect, "w-56")}
              value={typeof value === "string" ? value : ""}
              onChange={(e) => commit(e.currentTarget.value)}
              {...common}
            >
              {field.required ? null : <option value="">—</option>}
              {(field.options ?? []).map((option, i) => (
                <option key={textOf(option)} value={String(i)}>
                  {textOf(option)}
                </option>
              ))}
            </select>
          ) : (
            <input
              type={
                control.control === "number"
                  ? "number"
                  : control.control === "date"
                    ? "date"
                    : "text"
              }
              className={cn(fieldInput, "w-56")}
              value={typeof value === "string" ? value : ""}
              onChange={(e) => {
                setDraft(e.currentTarget.value);
                if (control.control === "date") commit(e.currentTarget.value);
              }}
              onBlur={(e) => {
                if (draft !== null) commit(e.currentTarget.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") commit(e.currentTarget.value);
              }}
              {...common}
            />
          )}
        </>
      )}
      {message ? (
        <p id={`${id}-message`} role="alert" className="text-xs text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
