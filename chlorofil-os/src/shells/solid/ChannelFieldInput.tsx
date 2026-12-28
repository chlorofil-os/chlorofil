/**
 * One generated input of a channel form (spec 07-commands §10 subset), as the React shell's
 * `FieldInput`: a checkbox, a select (an enum) or a typed input with its label (" *" when
 * required), description and error (`data-field`, `data-field-error`, `aria-invalid`,
 * `aria-describedby`).
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Show } from "solid-js";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import type { ChannelField } from "@/shell-common/notifications";
import type { ShellStrings } from "@/shell-common/strings";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";

export function ChannelFieldInput(props: {
  field: ChannelField;
  value?: string | boolean | undefined;
  error?: "required" | "invalid" | undefined;
  strings: ShellStrings;
  placeholder?: string | undefined;
  onChange: (value: string | boolean) => void;
}): JSX.Element {
  const id = createUniqueId();
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const described = () => (props.error ? errorId : props.field.description ? helpId : undefined);
  const label = () => `${props.field.label}${props.field.required ? " *" : ""}`;
  const text = () => (typeof props.value === "string" ? props.value : "");
  return (
    <Show
      when={props.field.input === "checkbox"}
      fallback={
        <div class="flex flex-col gap-1" data-field={props.field.name}>
          <label for={id} class="text-xs text-muted-foreground">
            {label()}
          </label>
          <Show
            when={props.field.input === "select"}
            fallback={
              <input
                id={id}
                type={props.field.input}
                class={fieldInput}
                value={text()}
                aria-invalid={props.error ? "true" : undefined}
                aria-describedby={described()}
                placeholder={props.placeholder}
                step={props.field.integer ? 1 : undefined}
                on:input={(event) => {
                  props.onChange(inputValue(event));
                }}
              />
            }
          >
            <select
              id={id}
              class={fieldSelect}
              value={text()}
              aria-invalid={props.error ? "true" : undefined}
              aria-describedby={described()}
              on:change={(event) => {
                props.onChange(inputValue(event));
              }}
            >
              <option value="" selected={text() === ""} />
              <For each={props.field.options ?? []}>
                {(option) => (
                  <option value={option} selected={text() === option}>
                    {option}
                  </option>
                )}
              </For>
            </select>
          </Show>
          <Show when={props.field.description && !props.error}>
            <p id={helpId} class="text-xs text-muted-foreground">
              {props.field.description}
            </p>
          </Show>
          <Show when={props.error}>
            {(error) => (
              <p id={errorId} data-field-error={error()} class="text-xs text-destructive">
                {error() === "required" ? props.strings.fieldRequired : props.strings.fieldInvalid}
              </p>
            )}
          </Show>
        </div>
      }
    >
      <label class="flex items-center gap-2 text-sm text-foreground" data-field={props.field.name}>
        <input
          type="checkbox"
          class={fieldCheckbox}
          checked={props.value === true}
          on:change={(event) => {
            props.onChange(inputChecked(event));
          }}
        />
        {label()}
      </label>
    </Show>
  );
}
