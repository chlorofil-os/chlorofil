/**
 * The quick switcher and command palette (spec 05-shell §2.7, §7; 10-shell-conformance §3.5
 * "switcher"), as the React shell's `QuickSwitcher`: while the switcher controller is open, a
 * top-anchored modal "Jump to card" (built anew per opening) with a `combobox` input
 * (`aria-activedescendant`, `aria-autocomplete="list"`) over a `listbox` of the controller's
 * groups of options, or the argument form of a chosen command; its "N results" in a polite live
 * region. Escape or a press on the backdrop closes it, and focus returns where it was (the stage
 * heading when that is gone). The state, keys and choices are the controller's.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Show } from "solid-js";
import { useControllerSnapshot } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import { menuGroupLabel, scrollArea } from "@/shell-common/classes";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { jumpLabel } from "@/shell-common/strings";
import {
  type NumberedGroup,
  numberedGroups,
  SWITCHER_LIST_ID as listId,
  switcherOptionId as optionId,
} from "@/shell-common/switcherView";
import { Keyed, KeyedFor } from "./dom";
import { watch } from "./reactive";
import type { SolidShell } from "./shell";
import { CommandForm } from "./CommandForm";
import { ModalDialog } from "./ModalDialog";
import { SwitcherOption } from "./SwitcherOption";

export function QuickSwitcher(props: { shell: SolidShell }): JSX.Element {
  const { shell } = props;
  const { switcher } = shell;
  const { strings } = shell.context.config;
  const snapshot = useControllerSnapshot(switcher);
  const label = jumpLabel(strings);
  let input: HTMLInputElement | undefined;

  watch(
    () => snapshot().activeIndex,
    (index) => {
      if (index >= 0)
        document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    },
  );

  const dismiss = () => {
    switcher.close();
    requestAnimationFrame(() => {
      if (nothingFocused()) focusStageHeading();
    });
  };
  const onInput = (event: Event) => {
    if (event.target instanceof HTMLInputElement) switcher.setQuery(event.target.value);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (switcher.key(event.key)) event.preventDefault();
  };
  const back = () => {
    switcher.back();
    queueMicrotask(() => input?.focus());
  };
  const groups = createMemo(() => numberedGroups(snapshot().groups));
  const options = (group: () => NumberedGroup) => (
    <KeyedFor each={group().options} by={(row) => row.option.key}>
      {(row) => (
        <SwitcherOption
          id={optionId(row().index)}
          shell={shell}
          option={row().option}
          active={row().index === snapshot().activeIndex}
          onHover={() => {
            switcher.setActive(row().index);
          }}
          onChoose={() => {
            switcher.choose(row().option);
          }}
        />
      )}
    </KeyedFor>
  );
  return (
    <Show when={snapshot().open}>
      <Keyed key={snapshot().session}>
        {() => (
          <ModalDialog label={label} placement="top" initialFocus={() => input} onDismiss={dismiss}>
            <Show
              when={snapshot().form}
              fallback={
                <>
                  <div class="shrink-0 border-b border-border p-3">
                    <input
                      ref={input}
                      role="combobox"
                      aria-expanded={snapshot().options.length > 0 ? "true" : "false"}
                      aria-controls={listId}
                      aria-autocomplete="list"
                      aria-activedescendant={
                        snapshot().activeIndex < 0 ? undefined : optionId(snapshot().activeIndex)
                      }
                      aria-label={label}
                      placeholder={strings.jumpPlaceholder}
                      spellcheck={false}
                      value={snapshot().query}
                      class="w-full bg-transparent px-1 py-1 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
                      on:input={onInput}
                      on:keydown={onKeyDown}
                    />
                  </div>
                  <div
                    id={listId}
                    role="listbox"
                    aria-label={strings.cardsSection}
                    class={cn("min-h-0 flex-1 overflow-y-auto p-1", scrollArea)}
                  >
                    <KeyedFor each={groups()} by={(group) => group.label || "results"}>
                      {(group) => (
                        <Show when={group().label} fallback={options(group)}>
                          <div role="group" aria-label={group().label}>
                            <div aria-hidden="true" class={menuGroupLabel}>
                              {group().label}
                            </div>
                            {options(group)}
                          </div>
                        </Show>
                      )}
                    </KeyedFor>
                    <Show when={snapshot().hint !== null}>
                      <p class="px-3 py-6 text-center text-sm text-muted-foreground">
                        {snapshot().hint}
                      </p>
                    </Show>
                  </div>
                </>
              }
            >
              {(form) => (
                <CommandForm
                  form={form()}
                  strings={strings}
                  formId="chlorofil-switcher-form"
                  setField={switcher.setField}
                  run={switcher.run}
                  onBack={back}
                />
              )}
            </Show>
            <div aria-live="polite" class="sr-only">
              {snapshot().announcement}
            </div>
          </ModalDialog>
        )}
      </Keyed>
    </Show>
  );
}
