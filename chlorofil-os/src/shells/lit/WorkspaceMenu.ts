/**
 * The workspace menu's button (spec 05-shell §1.3, 10-shell-conformance §3.9 "Workspace menu"),
 * `<chlorofil-lit-workspace-menu>`, as the Solid shell's `WorkspaceMenu` and workspaceMenu.ts:
 * `[⋯]` (`Ellipsis`, `data-workspace-menu-button`) in the stage title bar (`cards`) or the top bar
 * (`classic`), or with `header` the panel's workspace header, the root card's title as a menu
 * button ("Workspace menu: {title}"). Either opens the same menu, end-aligned under `[⋯]`, as tall
 * as the room below allows, two columns wide from `sm`: shell-common's groups
 * (`workspaceMenuGroups`) in its columns (`workspaceMenuColumns`) over the save status line, an
 * item opening the conflict dialog while conflicts are listed (spec 06-persistence-sync §1.1).
 * Its entries are read at open and on every workspace, tool list, panel and directory change: a
 * refusal is the registry's answer at open, not at mount.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { ASSISTANT_TYPE, selectShellLayout, selectSyncStatus, type WorkspaceState } from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { focusRing, hoverSurface, workspaceMenuWidth } from "@/shell-common/classes";
import { type MenuEntry, modShortcut } from "@/shell-common/menuEntries";
import { fill, syncStatusText } from "@/shell-common/strings";
import {
  assistantDocked,
  SYNC_STATUS_ICONS,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "@/shell-common/workspaceMenu";
import { definedAttrs, iconButton, iconSpan } from "./controls";
import { attrs, ShellElement } from "./element";
import { MenuButton, popupMenu } from "./menu";
import { Listen, toolsListen } from "./reactive";
import type { LitShell } from "./shell";
import type { PanelSnapshot } from "@/shell-common/panelController";

/** Marks the `[⋯]` button, so the shell can return focus to it after a layout switch. */
export const WORKSPACE_MENU_BUTTON_ATTR = "data-workspace-menu-button";

const HEADER_CLASS = cn(
  "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm font-semibold text-foreground transition-colors",
  hoverSurface,
  focusRing,
);

let statusIds = 0;

export class LitWorkspaceMenu extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    header: { type: Boolean },
  };

  declare shell: LitShell;
  declare header: boolean;
  private state: WorkspaceController<WorkspaceState> | undefined;
  private panelOpen: ControllerState<PanelSnapshot, boolean> | undefined;
  private readonly button = new MenuButton(this);
  private readonly statusId = `chlorofil-sync-status-${String((statusIds += 1))}`;

  constructor() {
    super();
    this.header = false;
  }

  override connectedCallback(): void {
    if (!this.state) {
      const shell = this.shell;
      this.state = new WorkspaceController(this, shell.context.store, (now) => now);
      this.panelOpen = new ControllerState(this, shell.panel, (now) => now.view.open);
      toolsListen(this, shell.context.registry);
      const root = shell.workspaces?.root;
      if (root) new Listen(this, (changed) => root.subscribe(() => changed()));
    }
    super.connectedCallback();
  }

  /** The menu's entries now and the status line's id while it is a line. */
  private entries(now: WorkspaceState): {
    readonly entries: MenuEntry[];
    readonly describedBy: string | undefined;
  } {
    const { context, dialogs, manageWorkspaces } = this.shell;
    const { registry, store, config, layout } = context;
    const { strings } = config;
    const directory = this.shell.workspaces?.root.getState();
    const status = selectSyncStatus(now);
    const text = syncStatusText(strings, status);
    const conflicted = status.state === "conflict";
    const groups = workspaceMenuGroups({
      registry,
      strings,
      theme: now.ui.theme,
      layout: selectShellLayout(now, layout),
      layoutOptions: layout,
      panelOpen: this.panelOpen?.value ?? false,
      assistantOpen: assistantDocked(now, ASSISTANT_TYPE),
      tree: () => store.getState().tree,
      workspaces: directory
        ? {
            directory: directory.directory,
            active: directory.active,
            manage: (create) => {
              manageWorkspaces.set(create ? "create" : "list");
            },
            tenants: directory.tenants,
            activeTenant: directory.activeTenant,
            me: directory.me,
          }
        : null,
    }).map(
      (group): MenuEntry => ({
        kind: "group",
        key: group.key,
        label: group.label,
        entries: group.items.map(
          ({ icon, modKey, checked, checkbox, ...item }): MenuEntry => ({
            kind: "item",
            ...item,
            ...(icon ? { icon: { name: icon } } : {}),
            ...(checked === undefined
              ? {}
              : { role: checkbox ? "menuitemcheckbox" : "menuitemradio", checked }),
            ...(modKey ? { shortcut: modShortcut(modKey) } : {}),
          }),
        ),
      }),
    );
    const entries: MenuEntry[] = [
      {
        kind: "columns",
        key: "groups",
        columns: workspaceMenuColumns(groups, (group) => group.key).map((column) =>
          column.flatMap((group, i): MenuEntry[] =>
            i > 0 ? [{ kind: "separator", key: `before-${group.key}` }, group] : [group],
          ),
        ),
      },
      { kind: "separator", key: "s4" },
      conflicted
        ? {
            kind: "item",
            key: "status",
            label: text,
            icon: { name: "triangle-alert" },
            onSelect: dialogs.showConflicts,
          }
        : {
            kind: "status",
            key: "status",
            id: this.statusId,
            text,
            icon: { name: SYNC_STATUS_ICONS[status.state] },
            alert: status.state === "error",
          },
    ];
    return { entries, describedBy: conflicted ? undefined : this.statusId };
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
    const menu = this.entries(now);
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
