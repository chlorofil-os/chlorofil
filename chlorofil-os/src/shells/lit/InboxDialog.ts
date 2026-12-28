/**
 * The inbox (spec 05-shell §5.3), `<chlorofil-lit-inbox-dialog>`, as the Solid shell's
 * `InboxDialog`: the user's notifications across workspaces, newest first, unread ones marked
 * (`data-unread`); a notification whose card it can open (the inbox's controller,
 * shell-common/inboxController.ts) opens it and is marked read; with Mark read and Remove; Mark all
 * read, Show older. Re-read on every change of the inbox model.
 */
import { html, type PropertyDeclarations, type TemplateResult, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { cn } from "@/lib/cn";
import { focusRing, inboxItem, readMark, toastAction, unreadMark } from "@/shell-common/classes";
import { type InboxModel, kindLabel } from "@/shell-common/notifications";
import { localDateTime } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { ShellElement, uniqueId } from "./element";
import { Listen } from "./reactive";
import type { LitShell } from "./shell";

const OPEN_CLASS = cn("rounded-sm text-left font-medium hover:underline", focusRing);

export class LitInboxDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    inbox: { attribute: false },
  };

  declare shell: LitShell;
  declare inbox: InboxModel;
  onClose: (() => void) | undefined;
  private listening = false;
  private readonly titleId = uniqueId();

  override connectedCallback(): void {
    if (!this.listening) {
      this.listening = true;
      new Listen(this, (changed) => this.inbox.subscribe(changed));
    }
    super.connectedCallback();
  }

  private readonly close = () => {
    this.onClose?.();
  };

  protected override render(): TemplateResult {
    const inbox = this.inbox;
    const controller = this.shell.inbox;
    const { strings } = this.shell.context.config;
    const state = inbox.get();
    const content = html`<div class="flex items-center gap-2">
        <h2 id=${this.titleId} class="flex-1 text-lg font-semibold text-foreground">
          ${strings.inboxTitle}
        </h2>
        <button
          type="button"
          data-inbox-read-all=""
          aria-disabled=${state.unread === 0 ? "true" : nothing}
          class=${toastAction}
          @click=${() => {
            if (inbox.get().unread > 0) void inbox.markAllRead();
          }}
        >
          ${strings.markAllRead}
        </button>
      </div>
      <ol data-sheet="inbox" class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        ${state.loaded && state.items.length === 0
          ? html`<li class="text-sm italic text-muted-foreground">${strings.inboxEmpty}</li>`
          : nothing}
        ${repeat(
          state.items,
          (n) => n.id,
          (n) =>
            html`<li
              data-notification=${n.id}
              data-kind=${n.kind}
              data-unread=${n.readAt === null ? "" : nothing}
              class=${inboxItem}
            >
              <span aria-hidden="true" class=${n.readAt === null ? unreadMark : readMark}></span>
              <div class="min-w-0 flex-1">
                <p class="text-xs text-muted-foreground">
                  ${localDateTime(n.createdAt)} · ${n.actor?.name ?? kindLabel(strings, n.kind)}
                </p>
                ${controller.opens(n)
                  ? html`<button
                      type="button"
                      data-notification-open=""
                      class=${OPEN_CLASS}
                      @click=${() => {
                        controller.openCard(n);
                      }}
                    >
                      ${n.text}
                    </button>`
                  : html`<p class="font-medium">${n.text}</p>`}
              </div>
              ${n.readAt === null
                ? html`<button
                    type="button"
                    data-notification-read=""
                    class=${toastAction}
                    @click=${() => void inbox.markRead([n.id])}
                  >
                    ${strings.markRead}
                  </button>`
                : nothing}
              <button
                type="button"
                data-notification-remove=""
                class=${toastAction}
                @click=${() => void inbox.remove(n.id)}
              >
                ${strings.removeNotification}
              </button>
            </li>`,
        )}
      </ol>
      <div class="flex justify-end gap-2">
        ${state.next
          ? html`<button type="button" class=${textButton()} @click=${() => void inbox.more()}>
              ${strings.inboxMore}
            </button>`
          : nothing}
        <button type="button" class=${textButton()} @click=${this.close}>${strings.close}</button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.titleId}
      .panelClass=${"flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"}
      .onDismiss=${this.close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}
