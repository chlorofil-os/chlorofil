/**
 * A modal dialog (spec 05-shell §2.4 rule 3, decision 184), `<chlorofil-lit-modal>`, as the Solid
 * shell's `ModalDialog`: a native `<dialog>` opened with `showModal()` once rendered, in the top
 * layer over its backdrop, the rest of the page inert; its contents the `content` template. Escape
 * is consumed on the dialog (the native cancel suppressed) and dismisses it, so the shell's key
 * controller does not also zoom out; Ctrl/Cmd chords stop here (default kept). Tab and Shift+Tab
 * wrap inside it; a press on the backdrop dismisses it. Focus goes to `initialFocus` (a getter),
 * else the first focusable element, and returns on removal to the element that had it. It fades
 * in; its owner calls `leave` while it is still on the page, for the exit copy.
 * `placement` `top` is the quick switcher's. `dismissable` `false` (decision 319): Escape and the
 * backdrop leave it open; only its owner removes it.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
import { captureExit, finishExits } from "@/shell-common/overlays";
import { ShellElement } from "./element";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export class LitModalDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    label: { attribute: false },
    labelledBy: { attribute: false },
    describedBy: { attribute: false },
    placement: { attribute: false },
    panelClass: { attribute: false },
    content: { attribute: false },
    dismissable: { attribute: false },
  };

  declare label: string | undefined;
  declare labelledBy: string | undefined;
  declare describedBy: string | undefined;
  declare placement: keyof typeof dialogPlacement | undefined;
  declare panelClass: string | undefined;
  declare content: unknown;
  declare dismissable: false | undefined;
  initialFocus: (() => HTMLElement | null | undefined) | undefined;
  onDismiss: (() => void) | undefined;
  private restoreTo: FocusTarget | null = null;
  private opened = false;
  private left = false;

  private dialog(): HTMLDialogElement | null {
    return this.querySelector<HTMLDialogElement>(":scope > dialog");
  }

  private readonly dismiss = () => {
    if (this.dismissable !== false) this.onDismiss?.();
  };

  private readonly cancel = (event: Event) => {
    event.preventDefault();
  };

  private readonly closed = () => {
    const el = this.dialog();
    if (el && !el.open && !this.left) this.dismiss();
  };

  protected override firstUpdated(): void {
    const el = this.dialog();
    if (!el || this.opened) return;
    this.opened = true;
    this.restoreTo = activeFocusTarget();
    el.addEventListener("cancel", this.cancel);
    finishExits();
    if (!el.open) el.showModal();
    el.addEventListener("close", this.closed);
    const wanted = this.initialFocus?.();
    const first = (wanted?.isConnected ? wanted : null) ?? el.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el).focus();
  }

  /** Takes the exit copy while the dialog is on the page and closes it; returns the copy's play. */
  leave(): (() => void) | null {
    const el = this.dialog();
    if (!el || this.left) return null;
    this.left = true;
    const play = captureExit(el, true);
    if (el.open) el.close();
    return play;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    const el = this.dialog();
    if (el) {
      el.removeEventListener("cancel", this.cancel);
      el.removeEventListener("close", this.closed);
      this.left = true;
      if (el.open) el.close();
    }
    if (this.restoreTo?.isConnected) this.restoreTo.focus();
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      this.dismiss();
      return;
    }
    const el = this.dialog();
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

  private readonly onClick = (event: MouseEvent) => {
    const el = this.dialog();
    if (!el || event.target !== el) return;
    const r = el.getBoundingClientRect();
    const inside =
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom;
    if (!inside) this.dismiss();
  };

  protected override render(): TemplateResult {
    return html`<dialog
      role="dialog"
      aria-modal="true"
      aria-labelledby=${this.labelledBy ?? nothing}
      aria-label=${this.label ?? nothing}
      aria-describedby=${this.describedBy ?? nothing}
      class=${cn(dialogPanel, dialogPlacement[this.placement ?? "center"], this.panelClass)}
      @keydown=${this.onKeyDown}
      @click=${this.onClick}
    >
      ${this.content}
    </dialog>`;
  }
}
