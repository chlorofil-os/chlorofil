/**
 * The Lit shell's dialog parts (spec 05-shell §4.4, §4.6, 06-persistence-sync §3, 07-commands §4),
 * as the Solid shell's dialogs.ts: the text buttons' classes, the event value readers, `Flash` (a
 * flag that reads true for a while after `flash`, a "Copied" label, as a reactive controller of its
 * host), the registry confirmation's wording, and `confirmDialog`, the confirmation template
 * (title, message, the caller's details, Cancel the default focused button, the confirm button in
 * the `destructive` token for a permanent delete) on `<chlorofil-lit-modal>`, and
 * `noticeDialog`, a message with Close. The rules are shell-common's.
 */
import { html, nothing, type ReactiveController, type ReactiveControllerHost } from "lit";
import { type ConfirmRequest, selectNode } from "@/core";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant } from "@/shell-common/classes";
import { type ConfirmText, confirmText } from "@/shell-common/confirm";
import { numberShown } from "@/shell-common/strings";
import { uniqueId } from "./element";
import type { LitShell } from "./shell";

/** A text button's classes (DS §2.9). */
export function textButton(variant: keyof typeof buttonVariant = "secondary", extra?: string) {
  return cn(buttonBase, buttonVariant[variant], extra);
}

/** The value of the input or select an event came from ("" otherwise). */
export function inputValue(event: Event): string {
  const { target } = event;
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    ? target.value
    : "";
}

/** Whether the checkbox an event came from is checked. */
export function inputChecked(event: Event): boolean {
  return event.target instanceof HTMLInputElement && event.target.checked;
}

/** Selects the text of the input an event came from (a link to copy by hand). */
export function selectInput(event: Event): void {
  if (event.target instanceof HTMLInputElement) event.target.select();
}

/** A flag set by `flash` and cleared `ms` later, updating its host. */
export class Flash implements ReactiveController {
  on = false;
  private readonly host: ReactiveControllerHost;
  private readonly ms: number;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: ReactiveControllerHost, ms: number) {
    this.host = host;
    this.ms = ms;
    host.addController(this);
  }

  readonly flash = () => {
    clearTimeout(this.timer);
    this.on = true;
    this.host.requestUpdate();
    this.timer = setTimeout(() => {
      this.on = false;
      this.host.requestUpdate();
    }, this.ms);
  };

  hostDisconnected(): void {
    clearTimeout(this.timer);
    this.on = false;
  }
}

/** The registry confirmation's wording: the target card's number only where the shell shows it. */
export function toolConfirmText(shell: LitShell, request: ConfirmRequest): ConfirmText {
  const { store, config } = shell.context;
  return confirmText(config.strings, request, (id) => {
    const node = selectNode(store.getState().tree, id);
    return !!node && numberShown(config, node);
  });
}

/** What a confirmation shows and does. */
export interface ConfirmOptions {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly cancelLabel?: string | undefined;
  readonly destructive?: boolean | undefined;
  readonly confirmAnswer?: string | undefined;
  readonly extraActions?: unknown;
  readonly details?: unknown;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/** A confirmation (spec 05-shell §4.6): Escape, the backdrop and Cancel call `onCancel`. */
export function confirmDialog(options: ConfirmOptions): unknown {
  const titleId = uniqueId();
  const messageId = uniqueId();
  let cancel: HTMLButtonElement | null = null;
  const content = html`<h2 id=${titleId} class="text-lg font-semibold text-foreground">
      ${options.title}
    </h2>
    <p id=${messageId} class="mt-2 text-sm text-muted-foreground">${options.message}</p>
    ${options.details ?? nothing}
    <div class="mt-6 flex flex-wrap justify-end gap-2">
      <button
        type="button"
        data-confirm-cancel=""
        class=${textButton()}
        @click=${() => {
          options.onCancel();
        }}
      >
        ${options.cancelLabel ?? "Cancel"}
      </button>
      <button
        type="button"
        data-confirm-answer=${options.confirmAnswer ?? nothing}
        class=${textButton(options.destructive ? "destructive" : "primary")}
        @click=${() => {
          options.onConfirm();
        }}
      >
        ${options.confirmLabel}
      </button>
      ${options.extraActions ?? nothing}
    </div>`;
  return html`<chlorofil-lit-modal
    .labelledBy=${titleId}
    .describedBy=${messageId}
    .initialFocus=${() => {
      cancel ??= document.querySelector<HTMLButtonElement>(
        `[aria-labelledby="${titleId}"] [data-confirm-cancel]`,
      );
      return cancel;
    }}
    .onDismiss=${options.onCancel}
    .content=${content}
  ></chlorofil-lit-modal>`;
}

/**
 * A message with a Close button (an import refused); Escape, the backdrop and Close call `onClose`.
 */
export function noticeDialog(
  title: string,
  message: string,
  closeLabel: string,
  onClose: () => void,
): unknown {
  const titleId = uniqueId();
  const messageId = uniqueId();
  const content = html`<h2 id=${titleId} class="text-lg font-semibold text-foreground">${title}</h2>
    <p id=${messageId} class="mt-2 break-words text-sm text-muted-foreground">${message}</p>
    <div class="mt-6 flex justify-end">
      <button type="button" class=${textButton()} @click=${onClose}>${closeLabel}</button>
    </div>`;
  return html`<chlorofil-lit-modal
    .labelledBy=${titleId}
    .describedBy=${messageId}
    .onDismiss=${onClose}
    .content=${content}
  ></chlorofil-lit-modal>`;
}
