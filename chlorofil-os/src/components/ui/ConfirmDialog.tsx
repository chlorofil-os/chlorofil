import { type ReactNode, useId, useRef } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Details under the message (e.g. the arguments of a registry call). */
  children?: ReactNode;
  /** The confirm button in the `destructive` token (a permanent delete). */
  destructive?: boolean;
  /** The confirm button's `data-confirm-answer`. */
  confirmAnswer?: string;
  /** Buttons after the confirm button (e.g. allow for the session, or always). */
  extraActions?: ReactNode;
}

/** Confirmation built on `Modal`. Cancel is the default (focused) button. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  children,
  destructive = false,
  confirmAnswer,
  extraActions,
}: ConfirmDialogProps) {
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      open={open}
      onDismiss={onCancel}
      title={title}
      describedBy={messageId}
      initialFocusRef={cancelRef}
    >
      <p id={messageId} className="mt-2 text-sm text-muted-foreground">
        {message}
      </p>
      {children}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button ref={cancelRef} onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button
          variant={destructive ? "destructive" : "primary"}
          onClick={onConfirm}
          {...(confirmAnswer ? { "data-confirm-answer": confirmAnswer } : {})}
        >
          {confirmLabel}
        </Button>
        {extraActions}
      </div>
    </Modal>
  );
}
