/**
 * The generic form of a card's runtime fields (spec 03-views §3.4, decision 166), in the Settings
 * dialog and where a view calls `ctx.mountFields`, as the React shell's `FieldsForm`: a section
 * headed "Fields" with one row per field of the parent's `fieldsFor` schema (`data-fields-form`),
 * disabled on a read-only card; nothing while no schema applies.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createUniqueId, type JSX, Show } from "solid-js";
import { type CardId, selectReadOnly } from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { KeyedFor } from "./dom";
import { useTree } from "./dialogs";
import { fieldForm } from "@/shell-common/fields";
import type { SolidShell } from "./shell";
import { FieldRow } from "./FieldRow";

export function FieldsForm(props: { shell: SolidShell; cardId: CardId }): JSX.Element {
  const tree = useTree(props.shell);
  const form = createMemo(() => fieldForm(tree(), props.cardId) ?? []);
  const readOnly = useWorkspace(props.shell.context.store, (state) =>
    selectReadOnly(state, props.cardId),
  );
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
              readOnly={readOnly()}
            />
          )}
        </KeyedFor>
      </section>
    </Show>
  );
}
