/**
 * What a shell's modal `<dialog>` does with keys, focus and presses on its backdrop (spec 05-shell
 * §2.4 rule 3). The shells open and close the dialog themselves.
 */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Focuses `wanted` while it is on the page, else the dialog's first focusable element. */
export function focusInitial(
  dialog: HTMLDialogElement,
  wanted: HTMLElement | null | undefined,
): void {
  const first = wanted?.isConnected ? wanted : dialog.querySelector<HTMLElement>(FOCUSABLE);
  (first ?? dialog).focus();
}

/** The parts of a keydown and of a click used here, so a framework's own event object fits too. */
type ModalKey = Pick<
  KeyboardEvent,
  | "key"
  | "ctrlKey"
  | "metaKey"
  | "shiftKey"
  | "defaultPrevented"
  | "preventDefault"
  | "stopPropagation"
>;
type ModalPress = Pick<MouseEvent, "target" | "clientX" | "clientY">;

/**
 * A key inside the dialog: Escape is consumed, so the shell's key controller does not also zoom
 * out, and runs `dismiss`; Tab and Shift+Tab wrap; Ctrl/Cmd chords stop here with their default
 * kept.
 */
export function modalKeydown(
  dialog: HTMLDialogElement | null | undefined,
  event: ModalKey,
  dismiss: () => void,
): void {
  if (event.ctrlKey || event.metaKey) {
    event.stopPropagation();
    return;
  }
  if (event.key === "Escape") {
    if (event.defaultPrevented) return;
    event.preventDefault();
    dismiss();
    return;
  }
  if (event.key !== "Tab" || !dialog) return;
  const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.closest("[hidden]"),
  );
  const { activeElement } = dialog.getRootNode() as Document | ShadowRoot;
  const [from, to] = event.shiftKey ? [items[0], items.at(-1)] : [items.at(-1), items[0]];
  if (to && activeElement !== from && dialog.contains(activeElement)) return;
  event.preventDefault();
  to?.focus();
}

/** A press on the dialog's backdrop: on the dialog itself, outside its box. */
export function onBackdrop(
  dialog: HTMLDialogElement | null | undefined,
  event: ModalPress,
): boolean {
  if (!dialog || event.target !== dialog) return false;
  const r = dialog.getBoundingClientRect();
  return (
    event.clientX < r.left ||
    event.clientX > r.right ||
    event.clientY < r.top ||
    event.clientY > r.bottom
  );
}
