/**
 * The workspace menu (spec 05-shell §1.2) every shell draws from one model: its groups and items
 * (`workspaceMenuGroups`) with their lucide icon names, Ctrl/Cmd hints and refusal reasons, the
 * choice groups Theme (Dark / Light) and Layout (Cards / Classic, absent when the developer locks
 * it), each item a registry call with caller `ui` that applies only when it is not already the
 * current choice, the two-column split and the save status line's icon.
 */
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

/** One radio item of a choice group: `tool` with `args` selects it. */
export interface MenuChoice<V extends string> {
  readonly value: V;
  readonly label: string;
  readonly checked: boolean;
  readonly tool: string;
  readonly args: JsonObject;
}

/** A group of radio items under its label. */
export interface MenuChoiceGroup<V extends string> {
  readonly key: "theme" | "layout";
  readonly label: string;
  readonly items: readonly MenuChoice<V>[];
}

/** The Theme group: Dark, Light and System, the chosen one checked. */
export function themeChoices(
  strings: ShellStrings,
  theme: ThemePreference,
): MenuChoiceGroup<ThemePreference> {
  const modes: readonly [ThemePreference, string][] = [
    ["dark", strings.themeDark],
    ["light", strings.themeLight],
    ["system", strings.themeSystem],
  ];
  return {
    key: "theme",
    label: strings.themeGroup,
    items: modes.map(([mode, label]) => ({
      value: mode,
      label,
      checked: theme === mode,
      tool: "ui.theme.set",
      args: { mode },
    })),
  };
}

/** The Layout group: Cards and Classic, the current layout checked; `null` while locked. */
export function layoutChoices(
  strings: ShellStrings,
  current: ShellLayout,
  options: LayoutOptions,
): MenuChoiceGroup<ShellLayout> | null {
  if (!options.userCanChange) return null;
  const layouts: readonly [ShellLayout, string][] = [
    ["cards", strings.layoutCards],
    ["classic", strings.layoutClassic],
  ];
  return {
    key: "layout",
    label: strings.layoutGroup,
    items: layouts.map(([layout, label]) => ({
      value: layout,
      label,
      checked: current === layout,
      tool: "ui.layout.set",
      args: { layout },
    })),
  };
}

export interface WorkspaceChoiceItem {
  readonly id: WorkspaceId;
  readonly label: string;
  readonly checked: boolean;
  readonly tool: string;
  readonly args: JsonObject;
}

export interface WorkspacesMenuGroup {
  readonly key: "workspaces";
  readonly label: string;
  readonly items: readonly WorkspaceChoiceItem[];
  readonly newWorkspaceLabel: string;
  readonly manageWorkspacesLabel: string;
}

/** The Workspaces group: listed workspaces as radio items, plus New and Manage. */
export function workspacesChoices(
  strings: ShellStrings,
  directory: readonly WorkspaceEntry[],
  activeId: WorkspaceId,
): WorkspacesMenuGroup {
  return {
    key: "workspaces",
    label: strings.workspacesGroup,
    items: directory.map((entry) => ({
      id: entry.id,
      label: entry.title,
      checked: entry.id === activeId,
      tool: "workspace.directory.open",
      args: { workspaceId: entry.id },
    })),
    newWorkspaceLabel: strings.newWorkspace,
    manageWorkspacesLabel: strings.manageWorkspaces,
  };
}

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
export const WORKSPACE_MENU_COLUMNS: readonly (readonly WorkspaceMenuGroupKey[])[] = [
  ["tenants", "workspaces", "navigate"],
  ["theme", "layout", "data", "assistant"],
];

/** `groups` split into `WORKSPACE_MENU_COLUMNS`, in their given order; empty columns dropped. */
export function workspaceMenuColumns<G>(groups: readonly G[], keyOf: (group: G) => string): G[][] {
  return WORKSPACE_MENU_COLUMNS.map((keys) =>
    groups.filter((group) => (keys as readonly string[]).includes(keyOf(group))),
  ).filter((column) => column.length > 0);
}

/** The lucide icon name of each theme choice (spec 05-shell §6.3); layouts have none. */
export const THEME_ICONS: Readonly<Record<ThemePreference, string>> = {
  dark: "moon",
  light: "sun",
  system: "monitor",
};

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
export interface WorkspaceMenuInput {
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
 * The workspace menu's groups (spec 05-shell §1.2): with more than one tenant first Tenants
 * ("Tenants · {me.name}", one radio item per tenant, `workspace.tenant.open`, decision 317), then
 * Workspaces (each one, the active checked; "New workspace…", "Manage workspaces…"), then Navigate ("Jump to
 * card…", Show / Hide navigation panel, Templates, Activity, Notification settings while
 * `ui.notifications.open` is registered, Keyboard shortcuts), Theme, Layout (when the user may
 * change it), Data (Export, Export as Markdown, Import…) and, while `ui.assistant.open` is
 * registered, Assistant: a checkbox item, checked while an assistant card is docked, that opens it
 * (`ui.assistant.open`) or, checked, undocks that card (`ui.card.undock` with its `cardId`). Every registry item is disabled
 * with its tool's refusal while `canCall` refuses; a chosen radio item that is already current does
 * nothing.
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
  const radio =
    (icons: Readonly<Partial<Record<string, string>>>) =>
    (item: MenuChoice<string> | WorkspaceChoiceItem, key: string): WorkspaceMenuItem => {
      const icon = icons[key];
      return {
        key,
        label: item.label,
        ...(icon ? { icon } : {}),
        checked: item.checked,
        disabledReason: toolReason(registry, strings, item.tool, item.args),
        onSelect: () => {
          if (!item.checked) call(item.tool, item.args);
        },
      };
    };
  const workspaceGroup = (
    ws: NonNullable<WorkspaceMenuInput["workspaces"]>,
  ): WorkspaceMenuGroup => {
    const listed = workspacesChoices(strings, ws.directory, ws.active);
    return {
      key: listed.key,
      label: listed.label,
      items: [
        ...listed.items.map((item) => radio({})(item, `ws-${item.id}`)),
        {
          key: "new-workspace",
          label: listed.newWorkspaceLabel,
          icon: "plus",
          disabledReason: toolReason(registry, strings, "workspace.directory.create", {}),
          onSelect: () => ws.manage(true),
        },
        {
          key: "manage-workspaces",
          label: listed.manageWorkspacesLabel,
          icon: "settings",
          disabledReason: null,
          onSelect: () => ws.manage(false),
        },
      ],
    };
  };
  const tenantGroup = (ws: NonNullable<WorkspaceMenuInput["workspaces"]>): WorkspaceMenuGroup[] => {
    const tenants = tenantChoices(ws);
    if (!tenants) return [];
    return [
      {
        key: "tenants",
        label: fill(strings.tenantsGroup, { name: ws.me.name }),
        items: tenants.map((tenant) =>
          radio({})(
            {
              id: tenant.id,
              label: tenant.label,
              checked: tenant.checked,
              tool: "workspace.tenant.open",
              args: { tenantId: tenant.id },
            },
            `tenant-${tenant.id}`,
          ),
        ),
      },
    ];
  };
  const choices = [
    themeChoices(strings, input.theme),
    layoutChoices(strings, input.layout, input.layoutOptions),
  ].filter((group) => group !== null);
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
    ...choices.map((group) => ({
      key: group.key,
      label: group.label,
      items: group.items.map((item: MenuChoice<string>) => radio(THEME_ICONS)(item, item.value)),
    })),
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
