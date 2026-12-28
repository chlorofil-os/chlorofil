/** The Lit shell's dialog parts: a flashing flag, the confirmation and the notice. */
import { html, nothing, type ReactiveController, type ReactiveControllerHost } from "lit";
import { textButton } from "@/shell-common/dialogParts";
import { uniqueId } from "./element";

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

/** What a confirmation shows and does. */
interface ConfirmOptions {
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
