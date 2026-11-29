/**
 * The toast stack (spec 05-shell §5.1), `<chlorofil-lit-toasts>`, as the Solid shell's
 * `ToastStack` and notices.ts: the toasts' controller's notices, newest last, in a polite live
 * region (an `error` toast is `role="alert"`), each with its text, its action (`aria-disabled`
 * while its tool refuses) and Dismiss; hover and focus pause its clear timer. A manual popover that
 * joins the open modal dialog while connected (shell-common/overlays.ts `joinModals`, decision
 * 196). The stack is a section the element owns and renders into itself, so a move into a dialog
 * never leaves a Lit part on a moved node; on disconnect it leaves wherever it is.
 */
import { html, nothing, render, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { ControllerState } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { toast as toastClass, toastAction, toastLevel, toastStack } from "@/shell-common/classes";
import { joinModals } from "@/shell-common/overlays";
import type { ToastSnapshot, ToastView } from "@/shell-common/toastController";
import { toastRole } from "@/shell-common/toasts";
import { iconButton } from "./controls";
import { ShellElement } from "./element";
import type { LitShell } from "./shell";

export class LitToastStack extends ShellElement {
  static override properties = {
    shell: { attribute: false },
  };

  declare shell: LitShell;
  private toasts: ControllerState<ToastSnapshot, readonly ToastView[]> | undefined;
  private stack: HTMLElement | undefined;
  private stopJoin: (() => void) | undefined;

  override connectedCallback(): void {
    this.toasts ??= new ControllerState(this, this.shell.toasts, (now) => now.toasts);
    super.connectedCallback();
    if (!this.stack) {
      const stack = document.createElement("section");
      stack.setAttribute("popover", "manual");
      stack.setAttribute("aria-live", "polite");
      stack.setAttribute("data-toast-stack", "");
      stack.className = toastStack;
      this.stack = stack;
    }
    this.stack.setAttribute("aria-label", this.shell.context.config.strings.notifications);
    if (!this.stack.isConnected) this.append(this.stack);
    if (!this.stopJoin) {
      const root = this.getRootNode();
      if (root instanceof Document || root instanceof ShadowRoot) {
        this.stopJoin = joinModals(this.stack, root);
      }
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopJoin?.();
    this.stopJoin = undefined;
    this.stack?.remove();
  }

  protected override render(): typeof nothing {
    return nothing;
  }

  protected override updated(): void {
    if (this.stack) render(this.items(), this.stack);
  }

  private items(): TemplateResult {
    const controller = this.shell.toasts;
    const { strings } = this.shell.context.config;
    return html`${repeat(
      this.toasts?.value ?? [],
      (item) => item.notice.id,
      (item) => {
        const { notice } = item;
        const id = notice.id;
        return html`<div
          data-chlorofil-toast=${id}
          data-level=${notice.level}
          role=${toastRole(notice.level) ?? nothing}
          class=${cn(toastClass, toastLevel[notice.level])}
          @pointerenter=${() => controller.hold(id, "hover", true)}
          @pointerleave=${() => controller.hold(id, "hover", false)}
          @focusin=${() => controller.hold(id, "focus", true)}
          @focusout=${(event: FocusEvent) => {
            const el = event.currentTarget as HTMLElement;
            if (!el.contains(event.relatedTarget as Node | null)) {
              controller.hold(id, "focus", false);
            }
          }}
        >
          <p class="min-w-0 flex-1 break-words py-0.5">${notice.text}</p>
          ${notice.action
            ? html`<button
                type="button"
                data-toast-action=""
                aria-disabled=${item.blocked ? "true" : nothing}
                class=${toastAction}
                @click=${() => controller.run(id)}
              >
                ${notice.action.label}
              </button>`
            : nothing}
          ${iconButton({
            icon: "x",
            size: "xs",
            label: strings.dismissNotice,
            resolver: this.shell.iconResolver,
            onPress: () => controller.dismiss(id),
          })}
        </div>`;
      },
    )}`;
  }
}
