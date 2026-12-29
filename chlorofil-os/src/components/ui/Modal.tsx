import { type ReactNode, type RefObject, useId, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
import { focusInitial, modalKeydown, onBackdrop } from "@/shell-common/modalKeys";
import { captureExit, finishExits } from "@/shell-common/overlays";
import { activeFocusTarget } from "@/lib/dom";

type ModalName =
  | {
      /** The heading drawn first in the dialog, which names it. */
      title: string;
      labelledBy?: never;
      label?: never;
    }
  | {
      /** id of the element naming the dialog, for a heading that does not come first or alone. */
      labelledBy: string;
      title?: never;
      label?: never;
    }
  | {
      /** The dialog's accessible name, when no visible heading names it. */
      label: string;
      title?: never;
      labelledBy?: never;
    };

/**
 * `top`: anchored at 12vh, 560px wide (at most the viewport minus 32px); below 640px full width at
 * the top edge, at most 100dvh tall.
 */
type Placement = keyof typeof dialogPlacement;

type ModalProps = ModalName & {
  open: boolean;
  onDismiss: () => void;
  describedBy?: string;
  /** Focused on open; defaults to the first focusable element in the dialog. */
  initialFocusRef?: RefObject<HTMLElement>;
  /** Appended last to the panel's classes. */
  className?: string;
  placement?: Placement;
  children: ReactNode;
};

/**
 * A native modal `<dialog>`. Escape is consumed, so the shell's keys do not also zoom out; Ctrl/Cmd
 * chords stop here too (default kept, so copy works), so a shell shortcut does not act on the
 * workspace behind it. Focus returns to the element that had it.
 */
export function Modal(props: ModalProps) {
  return props.open ? <ModalDialog {...props} /> : null;
}

/** Mounted while `open`, so its cleanup runs before React removes it and can take the exit copy. */
function ModalDialog({
  onDismiss,
  title,
  labelledBy,
  label,
  describedBy,
  initialFocusRef,
  className,
  placement = "center",
  children,
}: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const restoreTo = activeFocusTarget();
    const cancel = (event: Event) => event.preventDefault();
    const closed = () => {
      if (!dialog.open) dismissRef.current();
    };
    dialog.addEventListener("cancel", cancel);
    finishExits();
    if (!dialog.open) dialog.showModal();
    dialog.addEventListener("close", closed);
    focusInitial(dialog, initialFocusRef?.current);
    return () => {
      dialog.removeEventListener("cancel", cancel);
      dialog.removeEventListener("close", closed);
      const play = captureExit(dialog, true);
      if (dialog.open) dialog.close();
      queueMicrotask(() => {
        if (!dialog.isConnected) play?.();
      });
      if (restoreTo?.isConnected) restoreTo.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening: the initial focus is read when it opens
  }, []);

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title === undefined ? labelledBy : titleId}
      aria-label={label}
      aria-describedby={describedBy}
      onKeyDown={(e) => modalKeydown(dialogRef.current, e, onDismiss)}
      onClick={(e) => {
        if (onBackdrop(dialogRef.current, e)) onDismiss();
      }}
      className={cn(dialogPanel, dialogPlacement[placement], className)}
    >
      {title === undefined ? null : (
        <h2 id={titleId} className="text-lg font-semibold text-foreground">
          {title}
        </h2>
      )}
      {children}
    </dialog>
  );
}
