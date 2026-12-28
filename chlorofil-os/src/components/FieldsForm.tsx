import { useId, useMemo } from "react";
import { selectReadOnly } from "@/core";
import {
  useCommandRegistry,
  useControllerSnapshot,
  useWorkspace,
  useWorkspaceStore,
  useWorkspaceTree,
} from "@/bindings/react";
import { useLatest } from "@/components/hooks";
import { type FieldControl, fieldForm } from "@/shell-common/fields";
import { createFieldRowController } from "@/shell-common/fieldRowController";
import { textOf } from "@/shell-common/layouts";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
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
export function FieldsForm({ cardId, strings }: { cardId: string; strings: ShellStrings }) {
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
  const store = useWorkspaceStore();
  const registry = useCommandRegistry();
  const latest = useLatest(control);
  const row = useMemo(
    () =>
      createFieldRowController(
        { store, registry, config: { strings } },
        cardId,
        () => latest.current,
      ),
    [store, registry, strings, cardId, latest],
  );
  const { draft, message } = useControllerSnapshot(row);
  const id = useId();
  const { field } = control;
  const value = draft ?? control.value;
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
            onChange={(e) => row.commit(e.currentTarget.checked)}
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
              onChange={(e) => row.commit(e.currentTarget.value)}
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
              onChange={(e) => row.input(e.currentTarget.value)}
              onBlur={(e) => row.blur(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") row.commit(e.currentTarget.value);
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
