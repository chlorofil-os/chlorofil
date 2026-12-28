/**
 * The workspace menu's button (spec 05-shell §1.3), `<chlorofil-lit-workspace-menu>`: `[⋯]` in the
 * stage title bar (`cards`) or the top bar (`classic`), or with `header` the panel's workspace
 * header, the root card's title as a menu button. Both open the same menu, end-aligned under
 * `[⋯]`. Its entries are read at open and on every workspace, tool list, panel and directory
 * change: a refusal is the registry's answer at open, not at mount.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import type { WorkspaceState } from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { focusRing, hoverSurface, workspaceMenuWidth } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import {
  syncStatusId,
  WORKSPACE_MENU_BUTTON_ATTR,
  workspaceMenuView,
} from "@/shell-common/workspaceMenuEntries";
import { definedAttrs, iconButton, iconSpan } from "./controls";
import { attrs, ShellElement } from "./element";
import { MenuButton, popupMenu } from "./menu";
import { Listen, toolsListen } from "./reactive";
import type { LitShell } from "./shell";

const HEADER_CLASS = cn(
  "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm font-semibold text-foreground transition-colors",
  hoverSurface,
  focusRing,
);

export class LitWorkspaceMenu extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    header: { type: Boolean },
  };

  declare shell: LitShell;
  declare header: boolean;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private readonly button = new MenuButton(this);
  private readonly statusId = syncStatusId();

  constructor() {
    super();
    this.header = false;
  }

  override connectedCallback(): void {
    if (!this.state) {
      const shell = this.shell;
      this.state = new WorkspaceController(this, shell.context.store, (now) => now);
      new ControllerState(this, shell.panel, (now) => now.view.open);
      toolsListen(this, shell.context.registry);
      const root = shell.workspaces?.root;
      if (root) new Listen(this, (changed) => root.subscribe(() => changed()));
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const now = this.state?.value;
    if (!now) return nothing;
    const shell = this.shell;
    const { strings } = shell.context.config;
    const button = this.button;
    const rootTitle = now.tree.title;
    const opened = button.opened();
    const trigger = this.header
      ? html`<button
          type="button"
          ${attrs(definedAttrs(button.aria()))}
          aria-label=${fill(strings.workspaceMenuOf, { title: rootTitle })}
          title=${rootTitle}
          class=${HEADER_CLASS}
          @click=${button.onClick}
          @keydown=${button.onKeyDown}
        >
          <span class="min-w-0 truncate">${rootTitle}</span>
          ${iconSpan(
            { name: "chevrons-up-down" },
            14,
            "shrink-0 text-muted-foreground",
            shell.iconResolver,
          )}
        </button>`
      : iconButton({
          icon: "ellipsis",
          label: strings.workspaceMenu,
          buttonClass: "shrink-0",
          resolver: shell.iconResolver,
          attrs: { ...button.aria(), [WORKSPACE_MENU_BUTTON_ATTR]: "" },
          onPress: button.onClick,
          onKeyDown: button.onKeyDown,
        });
    if (!opened) return trigger;
    const menu = workspaceMenuView(shell, this.statusId);
    return html`${trigger}${keyed(
      button.session,
      popupMenu({
        id: button.id,
        label: strings.workspaceMenu,
        entries: menu.entries,
        anchor: opened.opener,
        align: this.header ? "start" : "end",
        initialFocus: opened.focus,
        describedBy: menu.describedBy,
        fitBelow: true,
        menuClass: workspaceMenuWidth,
        opener: opened.opener,
        resolver: shell.iconResolver,
        onClose: button.close,
      }),
    )}`;
  }
}
