/**
 * The card picker (spec 05-shell §4.5, §4.9, 04-facts-query §6), as the React shell's
 * `MovePicker`, what the dialog queue's `picker` slot opens (Move to…, Copy to…, Link to existing
 * card…): a dialog listing every card as an indented tree, each disabled with its reason where the
 * card cannot go. The Move / Copy toggle (a radio group, arrow keys switch; none in link mode)
 * picks the call. A filter field (APG combobox) narrows the list to titles containing its text,
 * shown flat with their location; Up/Down, Home/End move over enabled rows only, Enter chooses.
 * The lit row is the hovered one, else the active one; a lit disabled row shows its reason inline,
 * and choosing it puts the reason in the live line. The state and the calls are picker.ts
 * `usePicker`'s.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import { PICKER_MODES, type PickerMode } from "@/shell-common/picker";
import type { PickerRequest } from "@/shell-common/tools/ui";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { KeyedFor } from "./dom";
import { usePicker } from "./picker";
import type { SolidShell } from "./shell";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";

export function CardPicker(props: {
  shell: SolidShell;
  request: PickerRequest;
  onClose: () => void;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const close = () => {
    props.onClose();
  };
  const picker = usePicker(shell, props.request, close);
  const titleId = createUniqueId();
  const listId = createUniqueId();
  const optionId = createUniqueId();
  let input: HTMLInputElement | undefined;
  const modeButtons: HTMLButtonElement[] = [];
  const rowId = (i: number) => `${optionId}-${String(i)}`;
  const modeLabel = (value: PickerMode) =>
    value === "move" ? strings.pickerMove : strings.pickerCopy;
  const onInputKey = (event: KeyboardEvent) => {
    const { handled, shown } = picker.key(event.key);
    if (!handled) return;
    event.preventDefault();
    if (shown !== undefined)
      document.getElementById(rowId(shown))?.scrollIntoView({ block: "nearest" });
  };
  const onModeKey = (event: KeyboardEvent) => {
    const next = picker.modeKey(event.key);
    if (!next) return;
    event.preventDefault();
    modeButtons[PICKER_MODES.findIndex((value) => value === next)]?.focus();
  };
  return (
    <ModalDialog
      labelledBy={titleId}
      placement="top"
      initialFocus={() => input}
      panelClass="p-0"
      onDismiss={close}
    >
      <div class="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <h2 id={titleId} class="shrink-0 truncate text-lg font-semibold text-foreground">
          {picker.title()}
        </h2>
        <Show when={props.request.mode !== "link"}>
          <div
            role="radiogroup"
            aria-label={strings.pickerMode}
            class="inline-flex shrink-0 self-start rounded-sm border border-border p-0.5"
          >
            <For each={PICKER_MODES}>
              {(value, i) => (
                <button
                  ref={(el) => {
                    modeButtons[i()] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={picker.mode() === value ? "true" : "false"}
                  tabindex={picker.mode() === value ? 0 : -1}
                  class={cn(
                    "rounded-sm px-3 py-1 text-sm font-medium transition-colors",
                    focusRing,
                    picker.mode() === value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  on:click={() => {
                    picker.setMode(value);
                  }}
                  on:keydown={onModeKey}
                >
                  {modeLabel(value)}
                </button>
              )}
            </For>
          </div>
        </Show>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={strings.pickerFilter}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            picker.rows()[picker.active()] ? rowId(picker.active()) : undefined
          }
          placeholder={strings.pickerFilter}
          spellcheck={false}
          value={picker.query()}
          class={cn(fieldInput, "w-full shrink-0")}
          on:input={(event) => {
            picker.setQuery(inputValue(event));
          }}
          on:keydown={onInputKey}
        />
        <div
          id={listId}
          role="listbox"
          aria-label={strings.pickerList}
          class={cn(
            "min-h-0 flex-1 overflow-y-auto rounded-sm border border-border py-1",
            scrollArea,
          )}
          on:mouseleave={() => {
            picker.hover(null);
          }}
        >
          <KeyedFor each={picker.rows()} by={(row) => row.id}>
            {(row, i) => (
              <div
                id={rowId(i())}
                role="option"
                aria-selected={i() === picker.active() ? "true" : "false"}
                aria-disabled={row().reason !== null ? "true" : undefined}
                aria-label={row().label}
                aria-description={row().reason ?? undefined}
                title={row().reason ?? undefined}
                data-picker-id={row().id}
                style={{ "padding-left": `${String(row().indent)}px` }}
                class={cn(
                  "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
                  i() === picker.lit() && "bg-accent",
                  row().reason !== null ? "text-muted-foreground" : "text-foreground",
                )}
                on:pointermove={() => {
                  picker.hover(i());
                }}
                on:mousedown={(event) => {
                  event.preventDefault();
                }}
                on:click={() => {
                  picker.click(i());
                }}
              >
                <Icon
                  icon={row().icon}
                  px={16}
                  iconClass="shrink-0 text-muted-foreground"
                  resolver={shell.iconResolver}
                />
                <span class="min-w-0 truncate">{row().title}</span>
                <Show when={row().location}>
                  <span class="min-w-0 shrink truncate text-xs text-muted-foreground">
                    {row().location}
                  </span>
                </Show>
                <Show when={row().reason !== null && i() === picker.lit()}>
                  <span data-picker-reason="" class="ml-auto shrink-0 text-xs italic">
                    {row().reason}
                  </span>
                </Show>
              </div>
            )}
          </KeyedFor>
        </div>
        <p aria-live="polite" class="shrink-0 text-sm text-destructive empty:hidden">
          {picker.error()}
        </p>
        <div class="flex shrink-0 justify-end">
          <button type="button" class={textButton()} on:click={close}>
            {strings.cancel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
