import { useEffect, useId, useRef } from "react";
import { Modal } from "@/components/ui";
import { scrollArea } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import { jumpLabel, type ShellStrings } from "@/shell-common/strings";
import { focusStageHeading } from "@/shell-common/stageHeading";
import type { SwitcherController } from "@/shell-common/switcherController";
import { CommandForm } from "./CommandForm";
import { SwitcherOption, Wrap } from "./SwitcherOption";
import { useControllerSnapshot } from "@/bindings/react";

/**
 * Quick switcher and command palette (spec 05-shell §2.7, §7). The dialog is built anew each time
 * it opens. Closing returns focus, or moves it to the stage H1 if the element that had it is gone.
 */
export function QuickSwitcher({
  controller,
  strings,
}: {
  controller: SwitcherController;
  strings: ShellStrings;
}) {
  const { open, session } = useControllerSnapshot(controller);
  return open ? <SwitcherDialog key={session} controller={controller} strings={strings} /> : null;
}

function SwitcherDialog({
  controller,
  strings,
}: {
  controller: SwitcherController;
  strings: ShellStrings;
}) {
  const { query, groups, options, activeIndex, hint, form, announcement } =
    useControllerSnapshot(controller);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optionId = useId();

  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(`${optionId}-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, optionId]);

  let index = -1;
  return (
    <Modal
      open
      label={jumpLabel(strings)}
      placement="top"
      initialFocusRef={inputRef}
      onDismiss={() => {
        controller.close();
        requestAnimationFrame(() => {
          if (nothingFocused()) focusStageHeading();
        });
      }}
    >
      {form ? (
        <CommandForm
          form={form}
          strings={strings}
          onField={controller.setField}
          onRun={controller.run}
          onBack={() => {
            controller.back();
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
        />
      ) : (
        <>
          <div className="shrink-0 border-b border-border p-3">
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded={options.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeIndex < 0 ? undefined : `${optionId}-${activeIndex}`}
              aria-label={jumpLabel(strings)}
              placeholder={strings.jumpPlaceholder}
              spellCheck={false}
              value={query}
              onChange={(e) => controller.setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (controller.key(e.key)) e.preventDefault();
              }}
              className="w-full bg-transparent px-1 py-1 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
          <div
            id={listId}
            role="listbox"
            aria-label={strings.cardsSection}
            className={cn("min-h-0 flex-1 overflow-y-auto p-1", scrollArea)}
          >
            {groups.map((group) => (
              <Wrap key={group.label || "results"} label={group.label}>
                {group.options.map((opt) => {
                  index++;
                  const i = index;
                  return (
                    <SwitcherOption
                      key={opt.key}
                      id={`${optionId}-${i}`}
                      option={opt}
                      active={i === activeIndex}
                      strings={strings}
                      onHover={() => controller.setActive(i)}
                      onChoose={() => controller.choose(opt)}
                    />
                  );
                })}
              </Wrap>
            ))}
            {hint === null ? null : (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">{hint}</p>
            )}
          </div>
        </>
      )}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </Modal>
  );
}
