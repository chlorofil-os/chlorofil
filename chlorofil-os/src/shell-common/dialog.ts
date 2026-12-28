/**
 * The Web Components shell's modal dialog (spec 05-shell §2.4 rule 3), as the React shell's
 * `Modal`: a native `<dialog>` opened with `showModal()` (the rest of the page is inert), Tab and
 * Shift+Tab wrap inside it, Escape closes it and is consumed, a press on the backdrop closes it,
 * and keys inside stop at the dialog, so the shell's key controller never acts behind it. Focus
 * goes to the initial target (else the first focusable element) and returns to the element that had
 * it when the dialog opened, read through open shadow roots. It fades in, and on close leaves an
 * exit copy that fades out (shell-common/overlays.ts, decision 184). Also the confirmation, notice
 * and copy-link dialogs (spec 05-shell §4.6, 06-persistence-sync §3, §9.3).
 */
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant, dialogPanel, dialogPlacement } from "./classes";
import { captureExit, finishExits } from "./overlays";
import type { ConfirmWording } from "./strings";
import { h } from "./dom";

/**
 * `center`: the default dialog; `top`: anchored at 12vh, 560px wide (the picker, spec 05-shell
 * §2.7).
 */
type DialogPlacement = keyof typeof dialogPlacement;

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let dialogIds = 0;

/** A fresh id for elements inside a dialog (`aria-labelledby`, `aria-describedby`). */
export function dialogId(name: string): string {
  dialogIds += 1;
  return `chlorofil-${name}-${dialogIds}`;
}

/** The focused element, read through open shadow roots. */
export function deepActiveElement(): HTMLElement | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof HTMLElement ? active : null;
}

/**
 * A text button for dialog footers and views, as the React shell's `Button` (shell-common's
 * `buttonBase` and `buttonVariant`); `className` is appended last.
 */
export function textButton(
  label: string,
  variant: keyof typeof buttonVariant = "secondary",
  attrs: Readonly<Record<string, string>> = {},
  className = "",
): HTMLButtonElement {
  return h(
    "button",
    { type: "button", ...attrs, class: cn(buttonBase, buttonVariant[variant], className) },
    label,
  );
}

interface ModalOptions {
  /** `aria-labelledby` (a heading inside `content`) or `aria-label`. */
  readonly labelledBy?: string;
  readonly label?: string;
  readonly describedBy?: string;
  readonly content: readonly Node[];
  /** Focused on open; default the first focusable element. */
  readonly initialFocus?: HTMLElement;
  readonly placement?: DialogPlacement;
  readonly className?: string;
  /** `data-dialog` on the dialog, naming it for tests. */
  readonly name: string;
  /** After it closed, for whatever reason (Escape, the backdrop, `close`). */
  readonly onClose?: () => void;
  /** `false`: Escape and the backdrop leave it open; only `close` closes it (decision 319). */
  readonly dismissable?: false;
}

/** An open dialog. */
export interface Modal {
  readonly dialog: HTMLDialogElement;
  readonly close: () => void;
  /** `listener` runs once it closed, for whatever reason, right after `onClose`. */
  readonly whenClosed: (listener: () => void) => void;
}

/**
 * Shows `dialog` modal in `host`, focused on `initialFocus`: its keys stop at it, Escape runs
 * `dismiss`, and once it closed focus goes back to what had it.
 */
export function showDialog(
  host: Element,
  dialog: HTMLDialogElement,
  initialFocus: HTMLElement,
  dismiss: () => void,
  onClose?: () => void,
): Modal {
  const restore = deepActiveElement();
  const closed = onClose ? [onClose] : [];
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    const play = captureExit(dialog, true);
    if (dialog.open) dialog.close();
    dialog.remove();
    play?.();
    for (const listener of closed) listener();
    if (restore?.isConnected) restore.focus();
  };
  dialog.addEventListener("cancel", (event) => event.preventDefault());
  dialog.addEventListener("close", close);
  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key !== "Escape" || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    event.preventDefault();
    dismiss();
  });
  finishExits();
  host.append(dialog);
  dialog.showModal();
  initialFocus.focus();
  return { dialog, close, whenClosed: (listener) => void closed.push(listener) };
}

/** Opens a modal dialog in `host` (a shadow root's frame, so the shell's styles apply). */
export function openModal(host: Element, options: ModalOptions): Modal {
  const placement = options.placement ?? "center";
  const dialog = h(
    "dialog",
    {
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": options.labelledBy,
      "aria-label": options.label,
      "aria-describedby": options.describedBy,
      "data-dialog": options.name,
      class: cn(dialogPanel, dialogPlacement[placement], options.className),
    },
    ...options.content,
  );
  const dismiss = () => {
    if (options.dismissable !== false) modal.close();
  };
  dialog.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.key !== "Tab") return;
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => !el.closest("[hidden]"),
    );
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = deepActiveElement();
    const inside = active !== null && dialog.contains(active);
    if (event.shiftKey && (active === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !inside)) {
      event.preventDefault();
      first.focus();
    }
  });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom;
    if (!inside) dismiss();
  });
  const initialFocus = options.initialFocus ?? dialog.querySelector<HTMLElement>(FOCUSABLE);
  const modal = showDialog(host, dialog, initialFocus ?? dialog, dismiss, options.onClose);
  return modal;
}

/**
 * A confirmation (spec 05-shell §4.6, 06-persistence-sync §3, 07-commands §4): title, message,
 * Cancel (the default, focused button) and the confirm button, `destructive` for a permanent
 * delete. Escape, the backdrop and Cancel cancel (then `onCancel` runs, also when `close` closes
 * it); `onConfirm` runs after the dialog closed.
 */
export function confirmDialog(
  host: Element,
  wording: ConfirmWording,
  options: {
    readonly cancelLabel: string;
    readonly destructive?: boolean;
    readonly name: string;
    readonly onConfirm: () => void;
    readonly onCancel?: () => void;
  },
): Modal {
  let confirmed = false;
  const titleId = dialogId(`${options.name}-title`);
  const messageId = dialogId(`${options.name}-message`);
  const cancel = textButton(options.cancelLabel, "secondary", { "data-dialog-cancel": "" });
  const confirm = textButton(
    wording.confirmLabel,
    options.destructive ? "destructive" : "primary",
    {
      "data-dialog-confirm": "",
    },
  );
  const modal = openModal(host, {
    name: options.name,
    labelledBy: titleId,
    describedBy: messageId,
    initialFocus: cancel,
    content: [
      h("h2", { id: titleId, class: "text-lg font-semibold text-foreground" }, wording.title),
      h("p", { id: messageId, class: "mt-2 text-sm text-muted-foreground" }, wording.message),
      h("div", { class: "mt-6 flex justify-end gap-2" }, cancel, confirm),
    ],
    onClose: () => {
      if (!confirmed) options.onCancel?.();
    },
  });
  cancel.addEventListener("click", modal.close);
  confirm.addEventListener("click", () => {
    confirmed = true;
    modal.close();
    options.onConfirm();
  });
  return modal;
}

/** A message with a Close button (an import refused, spec 06-persistence-sync §3). */
export function noticeDialog(
  host: Element,
  title: string,
  message: string,
  closeLabel: string,
  name: string,
): Modal {
  const titleId = dialogId(`${name}-title`);
  const messageId = dialogId(`${name}-message`);
  const close = textButton(closeLabel);
  const modal = openModal(host, {
    name,
    labelledBy: titleId,
    describedBy: messageId,
    content: [
      h("h2", { id: titleId, class: "text-lg font-semibold text-foreground" }, title),
      h("p", { id: messageId, class: "mt-2 break-words text-sm text-muted-foreground" }, message),
      h("div", { class: "mt-6 flex justify-end" }, close),
    ],
  });
  close.addEventListener("click", modal.close);
  return modal;
}
