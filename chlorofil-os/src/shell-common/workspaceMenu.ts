/** The workspace menu (spec 05-shell §1.2) every shell draws from one model. */
import {
  ASSISTANT_TYPE,
  type CardId,
  type CardNode,
  type CommandRegistry,
  type JsonObject,
  type LayoutOptions,
  linkTargetId,
  selectDockActiveTargetId,
  selectDockLinks,
  type ShellLayout,
  type SyncStatus,
  type TenantEntry,
  type TenantId,
  type ThemePreference,
  type WorkspaceEntry,
  type WorkspaceId,
  type WorkspaceState,
  type WorkspaceUser,
  selectNode,
} from "@/core";
import { toolReason } from "./controls";
import { modKeyOf } from "./shortcuts";
import { fill, type ShellStrings } from "./strings";
import { tenantChoices } from "./tenancy";
import { openTemplates, templatesCall } from "./tools/templateTools";

/** A group of the workspace menu (spec 05-shell §1.2). */
export type WorkspaceMenuGroupKey =
  | "tenants"
  | "workspaces"
  | "navigate"
  | "theme"
  | "layout"
  | "data"
  | "assistant";

/**
 * The workspace menu's two columns (spec 05-shell §1.2), side by side from the `sm` breakpoint and
 * stacked below it: Tenants, Workspaces and Navigate, then Theme, Layout, Data and Assistant. The
 * save status spans both, under them.
 */
const WORKSPACE_MENU_COLUMNS: readonly (readonly WorkspaceMenuGroupKey[])[] = [
  ["tenants", "workspaces", "navigate"],
  ["theme", "layout", "data", "assistant"],
];

/** `groups` split into `WORKSPACE_MENU_COLUMNS`, in their given order; empty columns dropped. */
export function workspaceMenuColumns<G>(groups: readonly G[], keyOf: (group: G) => string): G[][] {
  return WORKSPACE_MENU_COLUMNS.map((keys) =>
    groups.filter((group) => (keys as readonly string[]).includes(keyOf(group))),
  ).filter((column) => column.length > 0);
}

/** The save status line's lucide icon name per state (spec 06-persistence-sync §1.1). */
export const SYNC_STATUS_ICONS: Readonly<Record<SyncStatus["state"], string>> = {
  saved: "check",
  syncing: "refresh-cw",
  offline: "cloud-off",
  conflict: "triangle-alert",
  error: "triangle-alert",
};

/** One item of the workspace menu as every shell draws it. */
export interface WorkspaceMenuItem {
  readonly key: string;
  readonly label: string;
  /** A lucide icon name (kebab-case); none on the workspace and layout choices. */
  readonly icon?: string;
  /**
   * Checkable items: `menuitemradio` (the workspace, theme and layout choices), or
   * `menuitemcheckbox` with `checkbox` (Assistant).
   */
  readonly checked?: boolean;
  readonly checkbox?: true;
  /** The key of the item's Ctrl/Cmd chord (`KEYMAP`): the hint and `aria-keyshortcuts`. */
  readonly modKey?: string;
  /** Set: disabled for now, and why (decision 67). */
  readonly disabledReason: string | null;
  readonly onSelect: () => void;
}

/** A group of the workspace menu under its label. */
export interface WorkspaceMenuGroup {
  readonly key: WorkspaceMenuGroupKey;
  readonly label: string;
  readonly items: readonly WorkspaceMenuItem[];
}

/** What the workspace menu reads when it opens. */
interface WorkspaceMenuInput {
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
  readonly theme: ThemePreference;
  readonly layout: ShellLayout;
  readonly layoutOptions: LayoutOptions;
  readonly panelOpen: boolean;
  /** An assistant card is docked (`assistantDocked`): Assistant is checked and undocks it. */
  readonly assistantOpen: boolean;
  /** The workspace tree now: read for the docked assistant, for Templates and when it is chosen. */
  readonly tree: () => CardNode;
  /**
   * The workspaces: the directory, the active one, and "Manage workspaces…" (`create`: with the
   * new workspace's title field, "New workspace…"); the user, its tenants and the active one
   * (the Tenants group, decision 317).
   */
  readonly workspaces: {
    readonly directory: readonly WorkspaceEntry[];
    readonly active: WorkspaceId;
    readonly manage: (create: boolean) => void;
    readonly tenants: readonly TenantEntry[];
    readonly activeTenant: TenantId;
    readonly me: WorkspaceUser;
  } | null;
}

/**
 * The workspace menu's groups (spec 05-shell §1.2); Tenants only with more than one (decision 317).
 * Assistant undocks the docked assistant card while it is checked. Every registry item is disabled with
 * its tool's refusal; choosing the current radio item does nothing.
 */
export function workspaceMenuGroups(input: WorkspaceMenuInput): WorkspaceMenuGroup[] {
  const { registry, strings, workspaces } = input;
  const call = (tool: string, args: JsonObject = {}) => void registry.callTool(tool, args, "ui");
  const offered = new Set(registry.listTools("ui").map((t) => t.name));
  const tool = (
    key: string,
    label: string,
    icon: string,
    name: string,
    args: JsonObject = {},
  ): WorkspaceMenuItem => {
    const modKey = modKeyOf(name);
    return {
      key,
      label,
      icon,
      ...(modKey ? { modKey } : {}),
      disabledReason: toolReason(registry, strings, name, args),
      onSelect: () => call(name, args),
    };
  };
  const templates = templatesCall(input.tree());
  const assistantId = input.assistantOpen ? dockedOfType(input.tree(), ASSISTANT_TYPE) : undefined;
  const radio = (
    key: string,
    label: string,
    checked: boolean,
    name: string,
    args: JsonObject,
    icon?: string,
  ): WorkspaceMenuItem => ({
    key,
    label,
    ...(icon ? { icon } : {}),
    checked,
    disabledReason: toolReason(registry, strings, name, args),
    onSelect: () => {
      if (!checked) call(name, args);
    },
  });
  const workspaceGroup = (
    ws: NonNullable<WorkspaceMenuInput["workspaces"]>,
  ): WorkspaceMenuGroup => ({
    key: "workspaces",
    label: strings.workspacesGroup,
    items: [
      ...ws.directory.map(({ id, title }) =>
        radio(`ws-${id}`, title, id === ws.active, "workspace.directory.open", { workspaceId: id }),
      ),
      {
        ...tool("new-workspace", strings.newWorkspace, "plus", "workspace.directory.create"),
        onSelect: () => ws.manage(true),
      },
      {
        key: "manage-workspaces",
        label: strings.manageWorkspaces,
        icon: "settings",
        disabledReason: null,
        onSelect: () => ws.manage(false),
      },
    ],
  });
  const tenantGroup = (ws: NonNullable<WorkspaceMenuInput["workspaces"]>): WorkspaceMenuGroup[] => {
    const tenants = tenantChoices(ws);
    if (!tenants) return [];
    return [
      {
        key: "tenants",
        label: fill(strings.tenantsGroup, { name: ws.me.name }),
        items: tenants.map(({ id, label, checked }) =>
          radio(`tenant-${id}`, label, checked, "workspace.tenant.open", { tenantId: id }),
        ),
      },
    ];
  };
  return [
    ...(workspaces ? [...tenantGroup(workspaces), workspaceGroup(workspaces)] : []),
    {
      key: "navigate",
      label: strings.navigateGroup,
      items: [
        tool("jump", strings.jumpPlaceholder, "search", "ui.switcher.open"),
        tool(
          "panel",
          input.panelOpen ? strings.hidePanel : strings.showPanel,
          input.panelOpen ? "panel-left-close" : "panel-left-open",
          "ui.panel.toggle",
        ),
        {
          key: "templates",
          label: strings.templatesMenu,
          icon: "layout-template",
          disabledReason: toolReason(registry, strings, templates.tool, templates.args),
          onSelect: () => void openTemplates(registry, input.tree()),
        },
        tool("activity", strings.activityTitle, "history", "ui.activity.open"),
        ...(offered.has("ui.notifications.open")
          ? [
              tool(
                "notifications",
                strings.notificationSettingsMenu,
                "bell-ring",
                "ui.notifications.open",
              ),
            ]
          : []),
        tool("shortcuts", strings.shortcutsTitle, "keyboard", "ui.shortcuts.open"),
        tool("approvals", strings.approvalsTitle, "shield-check", "ui.approvals.open"),
        tool("debug", strings.debugTitle, "bug", "ui.debug.open"),
      ],
    },
    {
      key: "theme",
      label: strings.themeGroup,
      items: (
        [
          ["dark", strings.themeDark, "moon"],
          ["light", strings.themeLight, "sun"],
          ["system", strings.themeSystem, "monitor"],
        ] as const
      ).map(([mode, label, icon]) =>
        radio(mode, label, input.theme === mode, "ui.theme.set", { mode }, icon),
      ),
    },
    ...(input.layoutOptions.userCanChange
      ? [
          {
            key: "layout" as const,
            label: strings.layoutGroup,
            items: (
              [
                ["cards", strings.layoutCards],
                ["classic", strings.layoutClassic],
              ] as const
            ).map(([layout, label]) =>
              radio(layout, label, input.layout === layout, "ui.layout.set", { layout }),
            ),
          },
        ]
      : []),
    {
      key: "data",
      label: strings.dataGroup,
      items: [
        tool("export", strings.exportLabel, "download", "workspace.export"),
        tool("markdown", strings.exportMarkdown, "file-text", "workspace.export.markdown"),
        tool("import", strings.importLabel, "upload", "workspace.import"),
      ],
    },
    ...(offered.has("ui.assistant.open")
      ? [
          {
            key: "assistant" as const,
            label: strings.assistant,
            items: [
              {
                ...tool(
                  "assistant",
                  strings.assistant,
                  "sparkles",
                  input.assistantOpen ? "ui.card.undock" : "ui.assistant.open",
                  assistantId === undefined ? {} : { cardId: assistantId },
                ),
                checked: input.assistantOpen,
                checkbox: true as const,
              },
            ],
          },
        ]
      : []),
  ];
}

/**
 * The docked card of `type` (spec 05-shell §1.4): among the tabs the two slots show, then among
 * their other tabs; undefined while none is docked.
 */
function dockedOfType(tree: CardNode, type: string): CardId | undefined {
  const slots = ["side", "bottom"] as const;
  const shown = slots.map((slot) => selectDockActiveTargetId(tree, slot));
  const tabs = slots.flatMap((slot) => selectDockLinks(tree, slot).map(linkTargetId));
  return [...shown, ...tabs].find((id) => id !== undefined && selectNode(tree, id)?.type === type);
}

/**
 * Whether a docked card (spec 05-shell §1.4, any tab of either slot) is of the assistant card
 * `type` (spec 08-assistant §1).
 */
export function assistantDocked(state: WorkspaceState, type: string): boolean {
  return dockedOfType(state.tree, type) !== undefined;
}
