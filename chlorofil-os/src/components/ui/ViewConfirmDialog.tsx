import { type KeyboardEvent, useEffect, useId, useRef } from "react";
import { cn } from "@/lib/cn";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
import { captureExit, finishExits } from "@/shell-common/overlays";
import { Button } from "./Button";
import type { ConfirmDialogProps } from "./ConfirmDialog";

/**
 * A confirmation inside a card view (spec 03-views §1 rule 8): a native `<dialog>` in the view's
 * container, opened with `showModal()` (top layer), not a portal to `document.body`. Cancel is the
 * default (focused) button; Escape and the dialog's own close cancel. `aria-modal` only while it
 * is open: the shell's key controller stands down while any modal is in the document. It fades in
 * and out as the shells' dialogs (decision 184).
 */
export function ViewConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  children,
  destructive = false,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || open === dialog.open) return;
    if (open) {
      finishExits();
      dialog.showModal();
      cancelRef.current?.focus();
    } else {
      const play = captureExit(dialog, true);
      dialog.close();
      play?.();
    }
  }, [open]);
  const onKey = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    onCancel();
  };
  return (
    <dialog
      ref={dialogRef}
      aria-modal={open ? "true" : undefined}
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onKeyDown={onKey}
      onClose={() => {
        if (open) onCancel();
      }}
      className={cn(dialogPanel, dialogPlacement.center)}
    >
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {title}
      </h2>
      <p id={messageId} className="mt-2 text-sm text-muted-foreground">
        {message}
      </p>
      {children}
      <div className="mt-6 flex justify-end gap-2">
        <Button ref={cancelRef} onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant={destructive ? "destructive" : "primary"} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
