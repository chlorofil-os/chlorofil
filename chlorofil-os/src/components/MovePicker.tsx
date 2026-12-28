import { useId, useRef, useState } from "react";
import { useControllerSnapshot, useControllerStart } from "@/bindings/react";
import { resolveIcon } from "@/components/icons";
import { Button, Modal } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import type { ShellContext } from "@/shell-common/controller";
import { PICKER_MODES } from "@/shell-common/picker";
import { createPickerController } from "@/shell-common/pickerController";
import type { PickerRequest } from "@/shell-common/tools/ui";

/**
 * The Move picker (spec 05-shell §4.5; pickerController.ts), the touch and keyboard path for
 * moving, copying and linking a card: the Move / Copy toggle (a radio group; none in link mode), a
 * filter field (APG combobox, which keeps the focus) and every card as an indented tree. A lit
 * disabled row shows its reason inline, and choosing it puts the reason in the dialog's live line.
 */
export function MovePicker({
  shell,
  request,
  onClose,
}: {
  shell: ShellContext;
  request: PickerRequest;
  onClose: () => void;
}) {
  const { strings } = shell.config;
  const [picker] = useState(() => createPickerController(shell, request, onClose));
  useControllerStart(picker);
  const { mode, query, error, title, rows, active, lit } = useControllerSnapshot(picker);
  const titleId = useId();
  const listId = useId();
  const optionId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const modeRefs = useRef<(HTMLButtonElement | null)[]>([]);

  return (
    <Modal
      open
      onDismiss={onClose}
      labelledBy={titleId}
      placement="top"
      initialFocusRef={inputRef}
      className="p-0"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <h2 id={titleId} className="shrink-0 truncate text-lg font-semibold text-foreground">
          {title}
        </h2>
        {request.mode === "link" ? null : (
          <div
            role="radiogroup"
            aria-label={strings.pickerMode}
            className="inline-flex shrink-0 self-start rounded-sm border border-border p-0.5"
          >
            {PICKER_MODES.map((value, i) => (
              <button
                key={value}
                ref={(el) => {
                  modeRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={mode === value}
                tabIndex={mode === value ? 0 : -1}
                onClick={() => picker.setMode(value)}
                onKeyDown={(e) => {
                  const next = picker.modeKey(e.key);
                  if (!next) return;
                  e.preventDefault();
                  modeRefs.current[PICKER_MODES.findIndex((m) => m === next)]?.focus();
                }}
                className={cn(
                  "rounded-sm px-3 py-1 text-sm font-medium transition-colors",
                  focusRing,
                  mode === value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {value === "move" ? strings.pickerMove : strings.pickerCopy}
              </button>
            ))}
          </div>
        )}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={strings.pickerFilter}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={rows[active] ? `${optionId}-${active}` : undefined}
          placeholder={strings.pickerFilter}
          spellCheck={false}
          value={query}
          onChange={(e) => picker.setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            const { handled, shown } = picker.key(e.key);
            if (handled) e.preventDefault();
            if (shown === undefined) return;
            document.getElementById(`${optionId}-${shown}`)?.scrollIntoView({ block: "nearest" });
          }}
          className={cn(fieldInput, "w-full shrink-0")}
        />
        <div
          id={listId}
          role="listbox"
          aria-label={strings.pickerList}
          onMouseLeave={() => picker.hover(null)}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto rounded-sm border border-border py-1",
            scrollArea,
          )}
        >
          {rows.map((row, i) => {
            const Icon = resolveIcon(row.icon);
            const { reason, location } = row;
            return (
              <div
                key={row.id}
                id={`${optionId}-${i}`}
                role="option"
                aria-selected={i === active}
                aria-disabled={reason !== null ? "true" : undefined}
                aria-label={row.label}
                aria-description={reason ?? undefined}
                title={reason ?? undefined}
                data-picker-id={row.id}
                onPointerMove={() => picker.hover(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => picker.click(i)}
                style={{ paddingLeft: row.indent }}
                className={cn(
                  "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
                  i === lit && "bg-accent",
                  reason !== null ? "text-muted-foreground" : "text-foreground",
                )}
              >
                <Icon size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">{row.title}</span>
                {location ? (
                  <span className="min-w-0 shrink truncate text-xs text-muted-foreground">
                    {location}
                  </span>
                ) : null}
                {reason !== null && i === lit ? (
                  <span data-picker-reason="" className="ml-auto shrink-0 text-xs italic">
                    {reason}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        <p aria-live="polite" className="shrink-0 text-sm text-destructive empty:hidden">
          {error}
        </p>
        <div className="flex shrink-0 justify-end">
          <Button onClick={onClose}>{strings.cancel}</Button>
        </div>
      </div>
    </Modal>
  );
}
