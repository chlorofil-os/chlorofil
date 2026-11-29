/**
 * The generic form of a card's runtime fields (spec 03-views §3.4, decision 166) in the Settings
 * dialog, as the React shell's `FieldsForm`: a section headed "Fields" with one row per field of
 * the parent's `fieldsFor` schema (`data-fields-form`); nothing while no schema applies.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX, Show } from "solid-js";
import type { CardId } from "@/core";
import { KeyedFor } from "./dom";
import { useFieldsForm } from "./fields";
import type { SolidShell } from "./shell";
import { FieldRow } from "./FieldRow";

export function FieldsForm(props: {
  shell: SolidShell;
  cardId: CardId;
  readOnly?: boolean | undefined;
}): JSX.Element {
  const form = useFieldsForm(props.shell, props.cardId);
  const headingId = createUniqueId();
  const { strings } = props.shell.context.config;
  return (
    <Show when={form().length > 0}>
      <section
        aria-labelledby={headingId}
        data-fields-form={props.cardId}
        class="flex flex-col gap-3"
      >
        <h3 id={headingId} class="text-sm font-semibold text-foreground">
          {strings.fieldsHeading}
        </h3>
        <KeyedFor each={form()} by={(control) => control.field.name}>
          {(control) => (
            <FieldRow
              shell={props.shell}
              cardId={props.cardId}
              control={control()}
              readOnly={props.readOnly}
            />
          )}
        </KeyedFor>
      </section>
    </Show>
  );
}
