import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import type { ShellStrings } from "@/shell-common/strings";
import type { FormState } from "@/shell-common/switcher";

/**
 * The quick switcher's form for a command's remaining required arguments (spec 05-shell §7),
 * generated from its schema. Enter runs it; `onRun` returns the name of the first field with a
 * message, which takes focus.
 */
export function CommandForm({
  form,
  onField,
  onRun,
  onBack,
  strings,
}: {
  form: FormState;
  onField: (name: string, value: string | boolean) => void;
  onRun: () => string | undefined;
  onBack: () => void;
  strings: ShellStrings;
}) {
  const { command, values, error } = form;
  const headingId = useId();
  const fieldId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => formRef.current?.querySelector<HTMLElement>("input, select")?.focus(), []);

  const run = () => {
    const first = onRun();
    if (first !== undefined) document.getElementById(`${fieldId}-${first}`)?.focus();
  };

  return (
    <form
      ref={formRef}
      aria-labelledby={headingId}
      noValidate
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        run();
      }}
      className="flex min-h-0 flex-col"
    >
      <div className="shrink-0 border-b border-border p-3">
        <h2 id={headingId} className="text-sm font-semibold text-foreground">
          {command.title}
        </h2>
        {command.target ? (
          <p className="truncate text-xs text-muted-foreground">{command.target}</p>
        ) : null}
      </div>
      <div className="space-y-3 p-3">
        {command.fields.map((field) => {
          const id = `${fieldId}-${field.name}`;
          const raw = values[field.name];
          const message = form.invalid[field.name];
          if (field.kind === "boolean" && !field.options) {
            return (
              <label key={field.name} className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={raw === true}
                  onChange={(e) => onField(field.name, e.target.checked)}
                  className={fieldCheckbox}
                />
                {field.label}
              </label>
            );
          }
          return (
            <div key={field.name}>
              <label htmlFor={id} className="text-sm text-foreground">
                {field.label}
              </label>
              {field.options ? (
                <select
                  id={id}
                  value={typeof raw === "string" ? raw : "0"}
                  onChange={(e) => onField(field.name, e.target.value)}
                  className={cn(fieldSelect, "mt-1 w-full")}
                >
                  {field.options.map((value, k) => (
                    <option key={String(value)} value={String(k)}>
                      {String(value)}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={id}
                  type={field.kind === "string" ? "text" : "number"}
                  value={typeof raw === "string" ? raw : ""}
                  aria-invalid={message ? true : undefined}
                  aria-describedby={message ? `${id}-message` : undefined}
                  onChange={(e) => onField(field.name, e.target.value)}
                  className={cn(fieldInput, "mt-1 w-full")}
                />
              )}
              {message ? (
                <p id={`${id}-message`} className="mt-1 text-xs text-destructive">
                  {message}
                </p>
              ) : null}
            </div>
          );
        })}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t border-border p-3">
        <Button onClick={onBack}>{strings.commandBack}</Button>
        <Button variant="primary" onClick={run}>
          {strings.commandRun}
        </Button>
      </div>
    </form>
  );
}
