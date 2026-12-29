/**
 * The card menu (spec 05-shell §3), or the bulk menu of a selection the card heads. Closing without
 * a choice returns focus to the opener, else the stage heading. The request is taken once, as the
 * element connects (the workspace keys the menu per request): closing clears it before focus
 * returns and the chosen item runs.
 */
import { nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import type { WorkspaceState } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cardMenuModel, type CardMenuRequest } from "@/shell-common/menuController";
import { cardMenuEntry, CARD_MENU_ID } from "@/shell-common/menuEntries";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { ShellElement } from "./element";
import { popupMenu } from "./menu";
import { Listen, toolsListen } from "./reactive";
import type { LitShell } from "./shell";

export class LitCardMenu extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    request: { attribute: false },
  };

  declare shell: LitShell;
  declare request: CardMenuRequest<HTMLElement>;
  private taken: CardMenuRequest<HTMLElement> | undefined;
  private state: WorkspaceController<WorkspaceState> | undefined;

  override connectedCallback(): void {
    if (!this.state) {
      const shell = this.shell;
      this.taken = this.request;
      this.state = new WorkspaceController(this, shell.context.store, (now) => now);
      toolsListen(this, shell.context.registry);
      const { watches } = shell;
      new Listen(this, (changed) => watches.subscribe(() => changed()));
    }
    super.connectedCallback();
  }

  private readonly returnFocus = () => {
    const opener = this.taken?.opener;
    if (opener?.isConnected) opener.focus();
    if (!opener || document.activeElement !== opener) focusStageHeading();
  };

  protected override render(): TemplateResult | typeof nothing {
    const request = this.taken;
    if (!request || !this.state) return nothing;
    const { context, actions, watches } = this.shell;
    const model = cardMenuModel(
      context,
      request,
      {
        watches: watches.get(),
        shareOpens: actions.shareTool() === "ui.share.open",
      },
      actions,
    );
    if (!model) return nothing;
    return popupMenu({
      id: CARD_MENU_ID,
      label: model.label,
      entries: model.entries.map(cardMenuEntry),
      anchor: request.at ?? request.opener,
      align: "end",
      initialFocus: request.focusLast ? "last" : "first",
      opener: request.opener,
      returnFocus: this.returnFocus,
      resolver: this.shell.iconResolver,
      onClose: () => {
        this.shell.cardMenu.close();
      },
    });
  }
}
