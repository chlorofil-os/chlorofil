/**
 * A modal dialog (spec 05-shell §2.4 rule 3), `<chlorofil-lit-modal>`: a native `<dialog>` opened
 * with `showModal()` once rendered, its contents the `content` template. Escape and a press on the
 * backdrop ask to dismiss it; only its owner removes it, and calls `leave` while it is still on the
 * page, for the exit copy. Focus goes to `initialFocus` (a getter), else the first focusable
 * element, and returns on removal to the element that had it. `placement` `top` is the quick
 * switcher's.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
import { focusInitial, modalKeydown, onBackdrop } from "@/shell-common/modalKeys";
import { captureExit, finishExits } from "@/shell-common/overlays";
import { ShellElement } from "./element";

export class LitModalDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    label: { attribute: false },
    labelledBy: { attribute: false },
    describedBy: { attribute: false },
    placement: { attribute: false },
    panelClass: { attribute: false },
    content: { attribute: false },
  };

  declare label: string | undefined;
  declare labelledBy: string | undefined;
  declare describedBy: string | undefined;
  declare placement: keyof typeof dialogPlacement | undefined;
  declare panelClass: string | undefined;
  declare content: unknown;
  initialFocus: (() => HTMLElement | null | undefined) | undefined;
  onDismiss: (() => void) | undefined;
  private restoreTo: FocusTarget | null = null;
  private opened = false;
  private left = false;

  private dialog(): HTMLDialogElement | null {
    return this.querySelector<HTMLDialogElement>(":scope > dialog");
  }

  private readonly dismiss = () => {
    this.onDismiss?.();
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
    focusInitial(el, this.initialFocus?.());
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
    modalKeydown(this.dialog(), event, this.dismiss);
  };

  private readonly onClick = (event: MouseEvent) => {
    if (onBackdrop(this.dialog(), event)) this.dismiss();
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
