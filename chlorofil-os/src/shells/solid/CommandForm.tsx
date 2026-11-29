/**
 * The quick switcher's argument form (spec 05-shell §7), as the React shell's `CommandForm`: the
 * command's remaining required arguments generated from its schema subset (text or number inputs,
 * a checkbox, a select for an enum) under its title and target. Enter or Run runs it (`run`
 * returns the first field with a message, which takes focus); a tool error stays on the form as an
 * alert; Back returns to the list. Values and checks are the switcher controller's.
 *
 * @jsxImportSource solid-js
 */
import { For, type JSX, onMount, Show } from "solid-js";
import { cn } from "@/lib/cn";
import {
  buttonBase,
  buttonVariant,
  fieldCheckbox,
  fieldInput,
  fieldSelect,
} from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import type { FormState } from "@/shell-common/switcher";

const BUTTON = cn(buttonBase, buttonVariant.secondary);
const PRIMARY = cn(buttonBase, buttonVariant.primary);

const valueOf = (event: Event) =>
  event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
    ? event.target.value
    : "";
const checkedOf = (event: Event) =>
  event.target instanceof HTMLInputElement ? event.target.checked : false;
const text = (raw: string | boolean | undefined) => (typeof raw === "string" ? raw : "");

export function CommandForm(props: {
  form: FormState;
  strings: ShellStrings;
  formId: string;
  setField: (name: string, value: string | boolean) => void;
  run: () => string | undefined;
  onBack: () => void;
}): JSX.Element {
  let root: HTMLFormElement | undefined;
  const headingId = `${props.formId}-heading`;
  const fieldId = (name: string) => `${props.formId}-${name}`;
  onMount(() => root?.querySelector<HTMLElement>("input, select")?.focus());
  const submit = () => {
    const first = props.run();
    if (first !== undefined) document.getElementById(fieldId(first))?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    submit();
  };
  return (
    <form
      ref={root}
      aria-labelledby={headingId}
      novalidate
      class="flex min-h-0 flex-col"
      on:submit={(event) => {
        event.preventDefault();
      }}
      on:keydown={onKeyDown}
    >
      <div class="shrink-0 border-b border-border p-3">
        <h2 id={headingId} class="text-sm font-semibold text-foreground">
          {props.form.command.title}
        </h2>
        <Show when={props.form.command.target}>
          <p class="truncate text-xs text-muted-foreground">{props.form.command.target}</p>
        </Show>
      </div>
      <div class="space-y-3 p-3">
        <For each={props.form.command.fields}>
          {(field) => (
            <Show
              when={field.kind === "boolean" && !field.options}
              fallback={
                <div>
                  <label for={fieldId(field.name)} class="text-sm text-foreground">
                    {field.label}
                  </label>
                  <Show
                    when={field.options}
                    fallback={
                      <>
                        <input
                          id={fieldId(field.name)}
                          type={field.kind === "string" ? "text" : "number"}
                          value={text(props.form.values[field.name])}
                          aria-invalid={props.form.invalid[field.name] ? "true" : undefined}
                          aria-describedby={
                            props.form.invalid[field.name]
                              ? `${fieldId(field.name)}-message`
                              : undefined
                          }
                          class={cn(fieldInput, "mt-1 w-full")}
                          on:input={(event) => {
                            props.setField(field.name, valueOf(event));
                          }}
                        />
                        <Show when={props.form.invalid[field.name]}>
                          <p
                            id={`${fieldId(field.name)}-message`}
                            class="mt-1 text-xs text-destructive"
                          >
                            {props.form.invalid[field.name]}
                          </p>
                        </Show>
                      </>
                    }
                  >
                    {(options) => (
                      <select
                        id={fieldId(field.name)}
                        value={text(props.form.values[field.name]) || "0"}
                        class={cn(fieldSelect, "mt-1 w-full")}
                        on:change={(event) => {
                          props.setField(field.name, valueOf(event));
                        }}
                      >
                        <For each={options()}>
                          {(value, k) => <option value={String(k())}>{String(value)}</option>}
                        </For>
                      </select>
                    )}
                  </Show>
                </div>
              }
            >
              <label class="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={props.form.values[field.name] === true}
                  class={fieldCheckbox}
                  on:change={(event) => {
                    props.setField(field.name, checkedOf(event));
                  }}
                />
                {field.label}
              </label>
            </Show>
          )}
        </For>
        <Show when={props.form.error}>
          <p role="alert" class="text-sm text-destructive">
            {props.form.error}
          </p>
        </Show>
      </div>
      <div class="flex shrink-0 justify-end gap-2 border-t border-border p-3">
        <button
          type="button"
          class={BUTTON}
          on:click={() => {
            props.onBack();
          }}
        >
          {props.strings.commandBack}
        </button>
        <button type="button" class={PRIMARY} on:click={submit}>
          {props.strings.commandRun}
        </button>
      </div>
    </form>
  );
}
