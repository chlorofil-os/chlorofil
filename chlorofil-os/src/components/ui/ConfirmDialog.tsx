import { type ReactNode, useId, useRef } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

/** The props of `ConfirmDialog` and `ViewConfirmDialog`. */
export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  /** Default "Cancel". */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Details under the message (e.g. the arguments of a registry call, spec 07-commands §4). */
  children?: ReactNode;
  /** The confirm button in the `destructive` token (a permanent delete, spec 05-shell §4.6). */
  destructive?: boolean;
  /** Optional `data-confirm-answer` attribute on the confirm button (decision 265). */
  confirmAnswer?: string;
  /** Optional buttons rendered after the confirm button (e.g. session/always pre-approval). */
  extraActions?: ReactNode;
}

/**
 * Confirmation built on `Modal`. Cancel is the default (focused) button (spec 05-shell §4.6,
 * 07-commands §4). Used by the shell's delete dialog and as the command registry's confirm handler.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  children,
  destructive = false,
  confirmAnswer,
  extraActions,
}: ConfirmDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      open={open}
      onDismiss={onCancel}
      labelledBy={titleId}
      describedBy={messageId}
      initialFocusRef={cancelRef}
    >
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {title}
      </h2>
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
