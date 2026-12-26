/**
 * A modal dialog (spec 05-shell §2.4 rule 3, decision 184), as the React shell's `Modal`: a native
 * `<dialog>` opened with `showModal()` once mounted, in the top layer over its backdrop, the rest
 * of the page inert. Escape is consumed on the dialog (the native cancel suppressed) and dismisses
 * it, so the shell's key controller does not also zoom out; Ctrl/Cmd chords stop here (default
 * kept). Tab and Shift+Tab wrap inside it; a press on the backdrop dismisses it. Focus goes to
 * `initialFocus` (a getter), else the first focusable element, and returns on dispose to the
 * element that had it; it fades in and leaves an exit copy. `placement` `top` is the quick
 * switcher's. `dismissable` `false` keeps it open on Escape and the backdrop (decision 319).
 *
 * @jsxImportSource solid-js
 */
import { type JSX, onCleanup, onMount } from "solid-js";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
import { captureExit, finishExits } from "@/shell-common/overlays";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ModalDialog(props: {
  label?: string | undefined;
  labelledBy?: string | undefined;
  describedBy?: string | undefined;
  placement?: keyof typeof dialogPlacement | undefined;
  initialFocus?: (() => HTMLElement | null | undefined) | undefined;
  panelClass?: string | undefined;
  dismissable?: false | undefined;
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
    const wanted = props.initialFocus?.();
    const first = (wanted?.isConnected ? wanted : null) ?? el.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el).focus();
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
    if (event.ctrlKey || event.metaKey) {
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (props.dismissable !== false) dismiss();
      return;
    }
    const el = dialog;
    if (event.key !== "Tab" || !el) return;
    const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !el.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !el.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };
  const onClick = (event: MouseEvent) => {
    const el = dialog;
    if (!el || event.target !== el) return;
    const r = el.getBoundingClientRect();
    const inside =
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom;
    if (!inside && props.dismissable !== false) dismiss();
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
