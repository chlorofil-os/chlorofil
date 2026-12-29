/**
 * One control of the runtime field form (spec 03-views §3.4) labelled by its field: a select,
 * checkbox or date commits at once, text and number on Enter or blur; a refusal shows under it.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Match, Show, Switch, untrack } from "solid-js";
import type { CardId } from "@/core";
import { useControllerSnapshot } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import type { FieldControl } from "@/shell-common/fields";
import { textOf } from "@/shell-common/layouts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { createFieldRowController } from "@/shell-common/fieldRowController";
import type { SolidShell } from "./shell";

export function FieldRow(props: {
  shell: SolidShell;
  cardId: CardId;
  control: FieldControl;
  readOnly?: boolean | undefined;
}): JSX.Element {
  const id = createUniqueId();
  const row = untrack(() =>
    createFieldRowController(props.shell.context, props.cardId, () => props.control),
  );
  const view = useControllerSnapshot(row);
  const message = () => view().message;
  const value = () => view().draft ?? props.control.value;
  const common = () => ({
    id,
    disabled: props.readOnly ?? false,
    "data-field": props.control.field.name,
    "aria-invalid": message() ? ("true" as const) : undefined,
    "aria-describedby": message() ? `${id}-message` : undefined,
  });
  const inputType = () =>
    props.control.control === "number"
      ? "number"
      : props.control.control === "date"
        ? "date"
        : "text";
  const text = () => {
    const shown = value();
    return typeof shown === "string" ? shown : "";
  };
  const onInput = (event: Event) => {
    row.input(inputValue(event));
  };
  const onBlur = (event: Event) => {
    row.blur(inputValue(event));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") row.commit(inputValue(event));
  };
  return (
    <div class="flex flex-col gap-1">
      <Switch
        fallback={
          <>
            <label for={id} class="text-xs font-medium text-muted-foreground">
              {props.control.field.label}
            </label>
            <Show
              when={props.control.control === "select"}
              fallback={
                <input
                  type={inputType()}
                  class={cn(fieldInput, "w-56")}
                  value={text()}
                  {...common()}
                  on:input={onInput}
                  on:blur={onBlur}
                  on:keydown={onKeyDown}
                />
              }
            >
              <select
                class={cn(fieldSelect, "w-56")}
                value={text()}
                {...common()}
                on:change={(event) => {
                  row.commit(inputValue(event));
                }}
              >
                <Show when={!props.control.field.required}>
                  <option value="" selected={text() === ""}>
                    —
                  </option>
                </Show>
                <For each={props.control.field.options ?? []}>
                  {(option, i) => (
                    <option value={String(i())} selected={text() === String(i())}>
                      {textOf(option)}
                    </option>
                  )}
                </For>
              </select>
            </Show>
          </>
        }
      >
        <Match when={props.control.control === "checkbox"}>
          <label for={id} class="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              class={fieldCheckbox}
              checked={value() === true}
              {...common()}
              on:change={(event) => {
                row.commit(inputChecked(event));
              }}
            />
            {props.control.field.label}
          </label>
        </Match>
      </Switch>
      <Show when={message()}>
        <p id={`${id}-message`} role="alert" class="text-xs text-destructive">
          {message()}
        </p>
      </Show>
    </div>
  );
}
