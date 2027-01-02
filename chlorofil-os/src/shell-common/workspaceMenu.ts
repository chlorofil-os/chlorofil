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
import { membersOffered, tenantChoices } from "./tenancy";
import { openTemplates, templatesCall } from "./tools/templateTools";

export type WorkspaceMenuGroupKey =
  | "tenants"
  | "workspaces"
  | "navigate"
  | "theme"
  | "layout"
  | "data"
  | "assistant";

/** The workspace menu's columns, side by side from the `sm` breakpoint and stacked below it. */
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

/** The save status line's lucide icon name per state. */
export const SYNC_STATUS_ICONS: Readonly<Record<SyncStatus["state"], string>> = {
  saved: "check",
  syncing: "refresh-cw",
  offline: "cloud-off",
  conflict: "triangle-alert",
  error: "triangle-alert",
};

export interface WorkspaceMenuItem {
  readonly key: string;
  readonly label: string;
  /** A lucide icon name (kebab-case); none on the workspace and layout choices. */
  readonly icon?: string;
  /** A `menuitemradio`, or with `checkbox` a `menuitemcheckbox` (Assistant). */
  readonly checked?: boolean;
  readonly checkbox?: true;
  /** The key of the item's Ctrl/Cmd chord: the hint and `aria-keyshortcuts`. */
  readonly modKey?: string;
  /** Set: disabled for now, and why. */
  readonly disabledReason: string | null;
  readonly onSelect: () => void;
}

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
  /** The mount option `transfer`: Export, Export as Markdown and Import while on. */
  readonly transfer: Readonly<Record<"import" | "export", boolean>>;
  readonly panelOpen: boolean;
  /** An assistant card is docked: Assistant is checked and undocks it. */
  readonly assistantOpen: boolean;
  /** The workspace tree now, also read when an item is chosen. */
  readonly tree: () => CardNode;
  /**
   * `manage` opens "Manage workspaces…"; with `create` on the new workspace's title field.
   * `manages`: the directory lets users add workspaces (`managesWorkspaces`).
   */
  readonly workspaces: {
    readonly directory: readonly WorkspaceEntry[];
    readonly manages: boolean;
    readonly active: WorkspaceId;
    readonly manage: (create: boolean) => void;
    readonly tenants: readonly TenantEntry[];
    readonly activeTenant: TenantId;
    readonly me: WorkspaceUser;
  } | null;
}

/**
 * The workspace menu's groups (spec 05-shell §1.2); Tenants only with more than one. An item is
 * disabled with its tool's refusal, or left out when that is the want of a card type (a system card
 * the app did not register) or the directory's (it does not manage workspaces) or the mount's
 * (`transfer`). Manage workspaces… is left out when its dialog would only repeat the menu's
 * workspace list: no management, no Members tab, one tenant (decision 330). Choosing the current
 * radio item does nothing.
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
  /** `item()`, unless `name` is refused for want of its card type (decision 323). */
  const typed = (
    name: string,
    args: JsonObject,
    item: () => WorkspaceMenuItem,
  ): WorkspaceMenuItem[] => {
    const allowed = registry.checkCall(name, args, "ui");
    return allowed !== true && allowed.code === "unknownType" ? [] : [item()];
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
      ...(ws.manages
        ? [
            {
              ...tool("new-workspace", strings.newWorkspace, "plus", "workspace.directory.create"),
              onSelect: () => ws.manage(true),
            },
          ]
        : []),
      ...(ws.manages || membersOffered(registry) || tenantChoices(ws)
        ? [
            {
              key: "manage-workspaces",
              label: strings.manageWorkspaces,
              icon: "settings",
              disabledReason: null,
              onSelect: () => ws.manage(false),
            },
          ]
        : []),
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
        ...typed(templates.tool, templates.args, () => ({
          key: "templates",
          label: strings.templatesMenu,
          icon: "layout-template",
          disabledReason: toolReason(registry, strings, templates.tool, templates.args),
          onSelect: () => void openTemplates(registry, input.tree()),
        })),
        ...typed("ui.activity.open", {}, () =>
          tool("activity", strings.activityTitle, "history", "ui.activity.open"),
        ),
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
        ...typed("ui.shortcuts.open", {}, () =>
          tool("shortcuts", strings.shortcutsTitle, "keyboard", "ui.shortcuts.open"),
        ),
        ...typed("ui.approvals.open", {}, () =>
          tool("approvals", strings.approvalsTitle, "shield-check", "ui.approvals.open"),
        ),
        ...typed("ui.debug.open", {}, () =>
          tool("debug", strings.debugTitle, "bug", "ui.debug.open"),
        ),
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
    ...dataGroup(strings, input.transfer, tool),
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

/** The Data group: what `transfer` leaves on (decision 325), none when it leaves nothing. */
function dataGroup(
  strings: ShellStrings,
  transfer: WorkspaceMenuInput["transfer"],
  tool: (key: string, label: string, icon: string, name: string) => WorkspaceMenuItem,
): WorkspaceMenuGroup[] {
  const items = [
    ...(transfer.export
      ? [
          tool("export", strings.exportLabel, "download", "workspace.export"),
          tool("markdown", strings.exportMarkdown, "file-text", "workspace.export.markdown"),
        ]
      : []),
    ...(transfer.import ? [tool("import", strings.importLabel, "upload", "workspace.import")] : []),
  ];
  return items.length > 0 ? [{ key: "data", label: strings.dataGroup, items }] : [];
}

/** The docked card of `type`: among the tabs the two slots show, then among their other tabs. */
function dockedOfType(tree: CardNode, type: string): CardId | undefined {
  const slots = ["side", "bottom"] as const;
  const shown = slots.map((slot) => selectDockActiveTargetId(tree, slot));
  const tabs = slots.flatMap((slot) => selectDockLinks(tree, slot).map(linkTargetId));
  return [...shown, ...tabs].find((id) => id !== undefined && selectNode(tree, id)?.type === type);
}

/** Whether a docked card (any tab of either slot) is of the assistant card `type`. */
export function assistantDocked(state: WorkspaceState, type: string): boolean {
  return dockedOfType(state.tree, type) !== undefined;
}
