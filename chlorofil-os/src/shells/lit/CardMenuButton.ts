/**
 * `⋮` "Card actions" (spec 05-shell §4.1, §3.1), `<chlorofil-lit-card-menu-button>`, as the Solid
 * shell's `CardMenuButton`, for the rows and placeholders without a card toolbar: a menu button
 * for the card menu (`data-card-menu-button` its card's id). A click opens the card menu under it,
 * Down on its first item, Up on the last; pressed again it closes. `aria-expanded` follows the card
 * menu's controller; disabled with `ui.cardMenu.open`'s reason, re-read on every tool list change.
 */
import type { PropertyDeclarations, TemplateResult } from "lit";
import { ControllerState } from "@/bindings/lit";
import type { CardMenuRequest } from "@/shell-common/menuController";
import { iconButton } from "./controls";
import { ShellElement } from "./element";
import { toolsListen } from "./reactive";
import type { LitShell } from "./shell";
import { CARD_MENU_ID } from "@/shell-common/menuEntries";

export class LitCardMenuButton extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    cardId: { attribute: false },
    size: { attribute: false },
  };

  declare shell: LitShell;
  declare cardId: string;
  declare size: "xs" | "sm" | undefined;
  private request:
    | ControllerState<
        { readonly request: CardMenuRequest<HTMLElement> | null },
        CardMenuRequest<HTMLElement> | null
      >
    | undefined;

  override connectedCallback(): void {
    if (!this.request) {
      this.request = new ControllerState(this, this.shell.cardMenu, (now) => now.request);
      toolsListen(this, this.shell.context.registry);
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult {
    const { actions } = this.shell;
    const id = this.cardId;
    const request = this.request?.value;
    const expanded = request?.cardId === id && request.trigger === "button";
    const reason = actions.reason("ui.cardMenu.open", { cardId: id });
    const open = (event: Event, focusLast = false) => {
      if (!(event.currentTarget instanceof HTMLElement)) return;
      actions.openMenu({
        cardId: id,
        opener: event.currentTarget,
        trigger: "button",
        ...(focusLast ? { focusLast } : {}),
      });
    };
    return iconButton({
      icon: "ellipsis-vertical",
      label: this.shell.context.config.strings.cardActions,
      size: this.size ?? "sm",
      reason,
      resolver: this.shell.iconResolver,
      attrs: {
        "aria-haspopup": "menu",
        "aria-expanded": expanded ? "true" : "false",
        "aria-controls": expanded ? CARD_MENU_ID : undefined,
        "data-card-menu-button": id,
      },
      onPress: (event) => {
        event.stopPropagation();
        open(event);
      },
      onKeyDown: (event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        event.stopPropagation();
        if (!reason) open(event, event.key === "ArrowUp");
      },
    });
  }
}
