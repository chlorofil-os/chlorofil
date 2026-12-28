/**
 * The command registry's confirmation (spec 07-commands §4), as the React shell's
 * `ToolConfirmDialog`, what the dialog queue's `confirm` slot opens: tool title, caller, target
 * card number (where the shell shows it) and title, and behind a "Details" disclosure the
 * arguments as formatted JSON, strings cut at 200 characters with a "Show all" toggle. Cancel is
 * the default button; closing in any other way declines. Mounted once per request (keyed), so the
 * disclosure starts closed for each. Every word is the shell's `strings` (shell-common/confirm.ts
 * through dialogs.ts `toolConfirmText`).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, type JSX, Show } from "solid-js";
import type { ConfirmAnswer, ConfirmRequest } from "@/core";
import { cn } from "@/lib/cn";
import { focusRing, scrollArea } from "@/shell-common/classes";
import { textButton, toolConfirmText } from "@/shell-common/dialogParts";
import type { SolidShell } from "./shell";
import { ConfirmDialog } from "./ConfirmDialog";

export function ToolConfirmDialog(props: {
  shell: SolidShell;
  request: ConfirmRequest;
  onAnswer: (confirmed: ConfirmAnswer) => void;
}): JSX.Element {
  const { strings } = props.shell.context.config;
  const text = createMemo(() => toolConfirmText(props.shell.context, props.request));
  const [showAll, setShowAll] = createSignal(false);
  const [detailsOpen, setDetailsOpen] = createSignal(false);
  return (
    <ConfirmDialog
      title={text().title}
      message={text().message}
      confirmLabel={strings.allow}
      cancelLabel={strings.cancel}
      confirmAnswer="once"
      onCancel={() => {
        props.onAnswer(false);
      }}
      onConfirm={() => {
        props.onAnswer(true);
      }}
      extraActions={
        <Show when={props.request.remember}>
          <button
            type="button"
            data-confirm-answer="session"
            class={textButton()}
            on:click={() => {
              props.onAnswer("session");
            }}
          >
            {strings.allowSession}
          </button>
          <button
            type="button"
            data-confirm-answer="always"
            class={textButton()}
            on:click={() => {
              props.onAnswer("always");
            }}
          >
            {strings.allowAlways}
          </button>
        </Show>
      }
    >
      <details
        open={detailsOpen()}
        class="mt-3"
        on:toggle={(event) => {
          setDetailsOpen(
            event.currentTarget instanceof HTMLDetailsElement && event.currentTarget.open,
          );
        }}
      >
        <summary
          class={cn(
            "w-fit cursor-pointer rounded-sm text-xs text-muted-foreground hover:text-foreground",
            focusRing,
          )}
        >
          {strings.confirmDetails}
        </summary>
        <pre
          class={cn(
            "mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-background p-3 font-mono text-xs text-foreground",
            scrollArea,
          )}
        >
          {showAll() ? text().full : text().short}
        </pre>
        <Show when={text().full !== text().short}>
          <button
            type="button"
            class={cn("mt-1 rounded-sm text-xs text-primary hover:underline", focusRing)}
            on:click={() => setShowAll((now) => !now)}
          >
            {showAll() ? strings.showLess : strings.showAll}
          </button>
        </Show>
      </details>
    </ConfirmDialog>
  );
}
