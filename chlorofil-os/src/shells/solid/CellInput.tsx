/**
 * A table cell's inline editor (spec 03-views §3.2), as the React shell's `CellInput`: a
 * checkbox or a select commits on change, a text or number input on Enter or blur (Escape drops
 * the draft); only a value that differs from the cell's is committed. A checkbox and a select show
 * the cell's value again until the commit changes it, so a refused one leaves nothing behind. Keys
 * and clicks stay in the cell.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, For, type JSX, Show } from "solid-js";
import type { JsonValue } from "@/core";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { type CellEditor, editorValue, textOf } from "@/shell-common/layouts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";

export function CellInput(props: {
  editor: CellEditor;
  value?: JsonValue | undefined;
  label: string;
  onCommit?: ((value: JsonValue | undefined) => void) | undefined;
  oncommit?: ((value: JsonValue | undefined) => void) | undefined;
}): JSX.Element {
  const shown = createMemo(() => textOf(props.value));
  const [draft, setDraft] = createSignal<string | null>(null);
  const options = createMemo(() => (props.editor.options ?? []).map((option) => textOf(option)));
  const commit = (raw: string | boolean) => {
    setDraft(null);
    const next = editorValue(props.editor, raw);
    if (textOf(next) === shown()) return;
    const commitFn = props.onCommit ?? props.oncommit;
    commitFn?.(next);
  };
  const stop = (event: Event) => {
    event.stopPropagation();
  };
  const onKeydown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Enter" && event.currentTarget instanceof HTMLInputElement) {
      commit(event.currentTarget.value);
    }
    if (event.key === "Escape") setDraft(null);
  };
  const onBlur = (event: FocusEvent) => {
    if (draft() !== null) commit(inputValue(event));
  };
  return (
    <Show
      when={props.editor.kind === "boolean"}
      fallback={
        <Show
          when={props.editor.kind === "select"}
          fallback={
            <input
              type={props.editor.kind === "number" ? "number" : "text"}
              aria-label={props.label}
              class={cn(fieldInput, "w-36")}
              value={draft() ?? shown()}
              on:click={stop}
              on:input={(event) => {
                setDraft(inputValue(event));
              }}
              on:blur={onBlur}
              on:keydown={onKeydown}
            />
          }
        >
          <select
            aria-label={props.label}
            class={cn(fieldSelect, "w-36")}
            value={shown()}
            on:click={stop}
            on:keydown={stop}
            on:change={(event) => {
              commit(inputValue(event));
              event.currentTarget.value = shown();
            }}
          >
            <Show when={shown() === ""}>
              <option value="">—</option>
            </Show>
            <For each={options()}>{(option) => <option value={option}>{option}</option>}</For>
          </select>
        </Show>
      }
    >
      <input
        type="checkbox"
        aria-label={props.label}
        class={fieldCheckbox}
        checked={props.value === true}
        on:click={stop}
        on:change={(event) => {
          commit(inputChecked(event));
          event.currentTarget.checked = props.value === true;
        }}
      />
    </Show>
  );
}
