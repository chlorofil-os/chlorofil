/**
 * The shells' side of `ctx.confirm` and `ctx.pick` (spec 03-views §1.7, decision 195): one open
 * prompt per kind and view mount, settled once — with the user's answer, or with the fallback when
 * the view unmounts (its signal aborts) or asks again before the answer — and the wording both
 * shells give it. Each shell draws the prompt with its own confirmation dialog and menu.
 */
import type { ConfirmOptions, PickOptions } from "@/core";
import type { ShellStrings } from "./strings";

/** Shows a prompt with the function that answers it; returns the function that hides it. */
export type ShowPrompt<T> = (answer: (value: T) => void) => () => void;

/** A view mount's slot for one kind of prompt. */
export interface PromptSlot<T> {
  /**
   * Answers the open prompt with the fallback, then shows the new one; resolves with its answer,
   * or the fallback once `signal` aborts (the prompt is hidden then).
   */
  readonly open: (signal: AbortSignal, show: ShowPrompt<T>) => Promise<T>;
}

/** A slot whose prompts settle with `fallback` when they are not answered. */
export function createPromptSlot<T>(fallback: T): PromptSlot<T> {
  let current: ((value: T) => void) | null = null;
  return {
    open: (signal, show) =>
      new Promise<T>((resolve) => {
        current?.(fallback);
        if (signal.aborted) {
          resolve(fallback);
          return;
        }
        let done = false;
        let hide = (): void => undefined;
        const answer = (value: T) => {
          if (done) return;
          done = true;
          if (current === answer) current = null;
          signal.removeEventListener("abort", onAbort);
          hide();
          resolve(value);
        };
        const onAbort = () => answer(fallback);
        signal.addEventListener("abort", onAbort);
        current = answer;
        hide = show(answer);
      }),
  };
}

/** A `ctx.confirm` request in the shell's words: the defaults for its labels filled in. */
export interface ConfirmShown {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly destructive: boolean;
}

/** `request` with `strings.confirm` and `strings.cancel` as its default labels. */
export function confirmShown(strings: ShellStrings, request: ConfirmOptions): ConfirmShown {
  return {
    title: request.title,
    message: request.message ?? "",
    confirmLabel: request.confirmLabel ?? strings.confirm,
    cancelLabel: request.cancelLabel ?? strings.cancel,
    destructive: request.destructive === true,
  };
}

/** The picker's accessible name: `options.label`, else `strings.pickLabel`. */
export function pickLabelOf(strings: ShellStrings, options: PickOptions): string {
  return options.label ?? strings.pickLabel;
}

/** The key of item `index` in the shells' menus, and of the selected one (`initialKey`). */
export function pickKey(index: number): string {
  return `pick-${index}`;
}

/** The key of `options.selected`'s item, if any. */
export function selectedPickKey(options: PickOptions): string | undefined {
  const at = options.items.findIndex((item) => item.value === options.selected);
  return at < 0 ? undefined : pickKey(at);
}
