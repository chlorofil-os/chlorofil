/**
 * A modal dialog (spec 05-shell §2.4 rule 3): a native `<dialog>` opened with `showModal()` once
 * mounted. Escape and a press on the backdrop ask to dismiss it. Focus goes to `initialFocus` (a
 * getter), else the first focusable element, and returns on dispose to the element that had it.
 * `placement` `top` is the quick switcher's.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, onCleanup, onMount } from "solid-js";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
import { focusInitial, modalKeydown, onBackdrop } from "@/shell-common/modalKeys";
import { captureExit, finishExits } from "@/shell-common/overlays";

export function ModalDialog(props: {
  label?: string | undefined;
  labelledBy?: string | undefined;
  describedBy?: string | undefined;
  placement?: keyof typeof dialogPlacement | undefined;
  initialFocus?: (() => HTMLElement | null | undefined) | undefined;
  panelClass?: string | undefined;
  onDismiss: () => void;
  children?: JSX.Element;
}): JSX.Element {
  let dialog: HTMLDialogElement | undefined;
  let restoreTo: FocusTarget | null = null;
  const dismiss = () => {
    props.onDismiss();
  };
  const cancel = (event: Event) => {
    event.preventDefault();
  };
  const closed = () => {
    if (dialog && !dialog.open) dismiss();
  };

  onMount(() => {
    const el = dialog;
    if (!el) return;
    restoreTo = activeFocusTarget();
    el.addEventListener("cancel", cancel);
    finishExits();
    if (!el.open) el.showModal();
    el.addEventListener("close", closed);
    focusInitial(el, props.initialFocus?.());
  });
  onCleanup(() => {
    const el = dialog;
    if (!el) return;
    el.removeEventListener("cancel", cancel);
    el.removeEventListener("close", closed);
    const play = captureExit(el, true);
    if (el.open) el.close();
    queueMicrotask(() => {
      if (!el.isConnected) play?.();
    });
    if (restoreTo?.isConnected) restoreTo.focus();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    modalKeydown(dialog, event, dismiss);
  };
  const onClick = (event: MouseEvent) => {
    if (onBackdrop(dialog, event)) dismiss();
  };
  return (
    <dialog
      ref={(el) => (dialog = el)}
      role="dialog"
      aria-modal="true"
      aria-labelledby={props.labelledBy}
      aria-label={props.label}
      aria-describedby={props.describedBy}
      class={cn(dialogPanel, dialogPlacement[props.placement ?? "center"], props.panelClass)}
      on:keydown={onKeyDown}
      on:click={onClick}
    >
      {props.children}
    </dialog>
  );
}
