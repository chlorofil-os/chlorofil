/**
 * The navigation panel toggle (spec 05-shell §1.2, §2.3), `<chlorofil-lit-panel-toggle>`, as the
 * Solid shell's `PanelToggle`: `[≡]` in the stage title bar (`cards`) or the top bar (`classic`),
 * `ui.panel.toggle` through the panel controller; its label and icon follow the open state, it
 * controls `#chlorofil-nav-panel`, and a press on it is not "outside" the overlay panel.
 */
import { nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { ControllerState } from "@/bindings/lit";
import { modKeyShortcut } from "@/lib/dom";
import { NAV_PANEL_ID, PANEL_TOGGLE_ATTR } from "@/shell-common/tree";
import { iconButton } from "./controls";
import { ShellElement } from "./element";
import type { LitShell } from "./shell";
import type { PanelSnapshot } from "@/shell-common/panelController";

export class LitPanelToggle extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
  };

  declare shell: LitShell;
  private open: ControllerState<PanelSnapshot, boolean> | undefined;

  override connectedCallback(): void {
    this.open ??= new ControllerState(this, this.shell.panel, (now) => now.view.open);
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    if (!this.open) return nothing;
    const shell = this.shell;
    const { strings } = shell.context.config;
    const open = this.open.value;
    return iconButton({
      icon: open ? "panel-left-close" : "panel-left-open",
      label: open ? strings.hidePanel : strings.showPanel,
      resolver: shell.iconResolver,
      buttonClass: "shrink-0",
      attrs: {
        [PANEL_TOGGLE_ATTR]: "",
        "aria-controls": NAV_PANEL_ID,
        "aria-keyshortcuts": modKeyShortcut("\\"),
        "aria-expanded": open ? "true" : "false",
      },
      onPress: () => {
        shell.panel.toggle();
      },
    });
  }
}
