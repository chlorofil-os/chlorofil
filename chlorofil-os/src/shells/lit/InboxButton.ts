/**
 * The bell (spec 05-shell §5.3), `<chlorofil-lit-inbox-button>`, as the Solid shell's
 * `InboxButton` and notices.ts `useBell`: left of `[⋯]` while the backend offers notifications
 * (the inbox controller has a model), the unread count over it (`data-inbox-count`, "99+" past 99)
 * and in its label; it opens the inbox (`ui.inbox.open`). Re-read on every inbox change.
 */
import { html, type PropertyDeclarations, type TemplateResult, nothing } from "lit";
import { ControllerState } from "@/bindings/lit";
import { bellCount } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import type { InboxSnapshot } from "@/shell-common/inboxController";
import type { InboxModel } from "@/shell-common/notifications";
import { fill } from "@/shell-common/strings";
import { iconButton } from "./controls";
import { ShellElement } from "./element";
import { Listen } from "./reactive";
import type { LitShell } from "./shell";

export class LitInboxButton extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
  };

  declare shell: LitShell;
  private model: ControllerState<InboxSnapshot, InboxModel | null> | undefined;

  override connectedCallback(): void {
    if (!this.model) {
      const { inbox } = this.shell;
      this.model = new ControllerState(this, inbox, (now) => now.model);
      new Listen(this, (changed) => {
        let off: (() => void) | undefined;
        let model: InboxModel | null = null;
        const follow = () => {
          const next = inbox.snapshot().model;
          if (next === model) return;
          off?.();
          model = next;
          off = next?.subscribe(changed);
        };
        follow();
        const offInbox = inbox.subscribe(follow);
        return () => {
          offInbox();
          off?.();
        };
      });
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const model = this.model?.value;
    if (!model) return nothing;
    const { context } = this.shell;
    const { strings } = context.config;
    const unread = model.get().unread;
    const label = unread > 0 ? fill(strings.inboxUnread, { n: unread }) : strings.inboxButton;
    const count = unread > 0 ? (unread > 99 ? "99+" : String(unread)) : null;
    return html`<span class="relative inline-flex shrink-0">
      ${iconButton({
        icon: "bell",
        label,
        resolver: this.shell.iconResolver,
        attrs: { "data-inbox-button": "" },
        onPress: () => void callUi(context, "ui.inbox.open", {}),
      })}
      ${count
        ? html`<span aria-hidden="true" data-inbox-count=${unread} class=${bellCount}
            >${count}</span
          >`
        : nothing}
    </span>`;
  }
}
