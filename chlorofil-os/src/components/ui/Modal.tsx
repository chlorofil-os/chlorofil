import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import { cn } from "@/lib/cn";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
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
 * `center`: the default dialog. `top`: anchored at 12vh, 560px wide (at most the viewport minus
 * 32px); below 640px full width at the top edge, at most 100dvh tall (spec 05-shell §2.7, §2.8).
 */
type Placement = keyof typeof dialogPlacement;

type ModalProps = ModalName & {
  open: boolean;
  onDismiss: () => void;
  describedBy?: string;
  /** Focused on open; defaults to the first focusable element in the dialog. */
  initialFocusRef?: RefObject<HTMLElement>;
  /** Appended last to the panel's classes (spec 05-shell §9; precedence: `cn`). */
  className?: string;
  placement?: Placement;
  children: ReactNode;
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal dialog (spec 05-shell §2.4 rule 3, decision 184): a native `<dialog>` opened with
 * `showModal()`, in the top layer over its `::backdrop`, the rest of the page inert, as the Web
 * Components shell's (elements/dialog.ts). Escape is handled on the dialog's own element and
 * consumed with `preventDefault()` (the native cancel is suppressed), so the shell key controller
 * does not also zoom out; there is no `window` listener. Ctrl/Cmd chords stop here too
 * (`stopPropagation()`, default kept, so copy still works): a shell shortcut such as undo must not
 * act on the workspace behind the dialog. Tab and Shift+Tab wrap inside it; a press on the backdrop
 * dismisses it. Focus goes to the initial target, else the first focusable element, and returns to
 * the element that had it when the dialog opened. It fades in, and on close leaves an exit copy
 * that fades out (shell-common/overlays.ts).
 */
export function Modal(props: ModalProps) {
  return props.open ? <ModalDialog {...props} /> : null;
}

/**
 * The open dialog: mounted while `open`, so its cleanup runs before React removes it and can take
 * the exit copy.
 */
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
    const first =
      (initialFocusRef?.current?.isConnected ? initialFocusRef.current : null) ??
      dialog.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? dialog).focus();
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

  const onKeyDown = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.stopPropagation();
      return;
    }
    if (e.key === "Escape") {
      if (e.isDefaultPrevented()) return;
      e.preventDefault();
      onDismiss();
      return;
    }
    const dialog = dialogRef.current;
    if (e.key !== "Tab" || !dialog) return;
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !dialog.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  const onClick = (e: MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) onDismiss();
  };

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title === undefined ? labelledBy : titleId}
      aria-label={label}
      aria-describedby={describedBy}
      onKeyDown={onKeyDown}
      onClick={onClick}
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
