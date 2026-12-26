import { type ReactNode, useId, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  Bug,
  ChevronsUpDown,
  Download,
  Ellipsis,
  FileText,
  History,
  Keyboard,
  LayoutTemplate,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import {
  ASSISTANT_TYPE,
  type LayoutOptions,
  type PanelState,
  type ThemeMode,
  type ThemePreference,
} from "@/core";
import { IconButton, type IconComponent, type MenuEntry, MenuButton } from "@/components/ui";
import {
  useCommandRegistry,
  usePanelView,
  useWorkspaceStore,
  useWorkspaces,
  useShellLayout,
  useSyncStatus,
  useThemeMode,
  useThemePreference,
  useToolList,
  useUiCall,
  useWorkspaceTree,
} from "@/bindings/react";
import { focusRing, hoverSurface, workspaceMenuWidth } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { modKeyHint, modKeyShortcut } from "@/lib/dom";
import { SyncIndicator } from "./SyncIndicator";
import { toolReason } from "@/shell-common/controls";
import { fill, type ShellStrings, syncStatusText } from "@/shell-common/strings";
import {
  assistantDocked,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "@/shell-common/workspaceMenu";
import { ManageWorkspacesDialog } from "./ManageWorkspacesDialog";

/** The workspace menu popup: two columns wide from the `sm` breakpoint (spec 05-shell §1.2). */
const WIDE_MENU = workspaceMenuWidth;

/** Marks the `[⋯]` button so the shell can return keyboard focus to it after a layout switch. */
export const WORKSPACE_MENU_BUTTON_ATTR = "data-workspace-menu-button";

/**
 * Theme icons (spec 05-shell §1.2, §6.3): `Moon` for dark, `Sun` for light, `Monitor` for system.
 * Layouts have none.
 */
const CHOICE_ICONS: Readonly<Record<ThemePreference, IconComponent>> = {
  dark: Moon,
  light: Sun,
  system: Monitor,
};

/** The lucide icon of each icon name of the shared model (shell-common/workspaceMenu.ts). */
const ICONS: Readonly<Record<string, IconComponent>> = {
  bug: Bug,
  "bell-ring": BellRing,
  download: Download,
  "file-text": FileText,
  history: History,
  keyboard: Keyboard,
  "layout-template": LayoutTemplate,
  monitor: Monitor,
  moon: Moon,
  "panel-left-close": PanelLeftClose,
  "panel-left-open": PanelLeftOpen,
  plus: Plus,
  search: Search,
  settings: Settings,
  "shield-check": ShieldCheck,
  sparkles: Sparkles,
  sun: Sun,
  upload: Upload,
};

interface WorkspaceMenuProps {
  layout: LayoutOptions;
  panel: PanelState;
  strings: ShellStrings;
  /** Opens the conflict dialog (spec 06-persistence-sync §7). */
  onConflicts: () => void;
  /** Opens "Manage workspaces…", with the new workspace's title field for "New workspace…". */
  onManageWorkspaces?: (create: boolean) => void;
}

/**
 * The workspace menu's entries (spec 05-shell §1.2): shell-common's groups (`workspaceMenuGroups`,
 * shared with the Web Components shell) in its two columns (`workspaceMenuColumns`) over the status
 * line, the save status as a non-focusable line; while conflicts are listed it is an item that
 * opens the conflict dialog (spec 06-persistence-sync §1.1). `describedBy` is the status line's id
 * while there is one.
 */
function useWorkspaceMenu({
  layout,
  panel,
  strings,
  onConflicts,
  onManageWorkspaces,
}: WorkspaceMenuProps) {
  const registry = useCommandRegistry();
  const store = useWorkspaceStore();
  const { workspaces, activeId, entries: wsEntries } = useWorkspaces();
  const current = useShellLayout(layout);
  const theme = useThemePreference();
  const panelOpen = usePanelView(panel).open;
  useToolList("ui");
  const statusId = useId();
  const sync = useSyncStatus();
  const conflicted = sync.state === "conflict";
  const groups = (): MenuEntry[] =>
    workspaceMenuGroups({
      registry,
      strings,
      theme,
      layout: current,
      layoutOptions: layout,
      panelOpen,
      assistantOpen: assistantDocked(store.getState(), ASSISTANT_TYPE),
      tree: () => store.getState().tree,
      workspaces:
        workspaces && activeId !== null
          ? {
              directory: wsEntries,
              active: activeId,
              manage: (create) => onManageWorkspaces?.(create),
              tenants: workspaces.root.getState().tenants,
              activeTenant: workspaces.root.getState().activeTenant,
              me: workspaces.root.getState().me,
            }
          : null,
    }).map(
      (group): MenuEntry => ({
        kind: "group",
        key: group.key,
        label: group.label,
        entries: group.items.map(({ icon, modKey, checked, checkbox, ...item }): MenuEntry => {
          const Icon = icon ? ICONS[icon] : undefined;
          return {
            kind: "item",
            ...item,
            ...(Icon ? { icon: Icon } : {}),
            ...(checked === undefined
              ? {}
              : { role: checkbox ? "menuitemcheckbox" : "menuitemradio", checked }),
            ...(modKey
              ? { shortcut: { label: modKeyHint(modKey), aria: modKeyShortcut(modKey) } }
              : {}),
          };
        }),
      }),
    );
  const entries = (): MenuEntry[] => [
    {
      kind: "columns",
      key: "groups",
      columns: workspaceMenuColumns(groups(), (group) => group.key).map((column) =>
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
          label: syncStatusText(strings, sync),
          icon: AlertTriangle,
          onSelect: onConflicts,
        }
      : {
          kind: "note",
          key: "status",
          content: <SyncIndicator strings={strings} id={statusId} className="gap-2" />,
        },
  ];
  return { entries, describedBy: conflicted ? {} : { describedBy: statusId } };
}

/** `[⋯]` (spec 05-shell §1.2): in the stage title bar (`cards`) or the top bar (`classic`). */
export function WorkspaceMenu(props: WorkspaceMenuProps) {
  const [dialog, onManageWorkspaces] = useManageWorkspaces(props.strings);
  const { entries, describedBy } = useWorkspaceMenu({ ...props, onManageWorkspaces });
  const label = props.strings.workspaceMenu;
  return (
    <>
      <MenuButton
        menuLabel={label}
        entries={entries}
        align="end"
        fitBelow
        className={WIDE_MENU}
        {...describedBy}
      >
        {(trigger) => (
          <IconButton
            {...trigger}
            icon={Ellipsis}
            label={label}
            className="shrink-0"
            {...{ [WORKSPACE_MENU_BUTTON_ATTR]: "" }}
          />
        )}
      </MenuButton>
      {dialog}
    </>
  );
}

/**
 * The "Manage workspaces…" dialog of a workspace menu: the element to render and
 * the menu items' opener (`create`: with the new workspace's title field).
 */
function useManageWorkspaces(
  strings: ShellStrings,
): readonly [ReactNode, (create: boolean) => void] {
  const [managing, setManaging] = useState<"list" | "create" | null>(null);
  const dialog = managing ? (
    <ManageWorkspacesDialog
      key={managing}
      open
      create={managing === "create"}
      onClose={() => setManaging(null)}
      strings={strings}
    />
  ) : null;
  return [dialog, (create) => setManaging(create ? "create" : "list")] as const;
}

/**
 * Theme toggle in the `classic` top bar (spec 05-shell §1.2): names and shows the theme it switches
 * to, `Sun` while dark, `Moon` while light.
 */
export function ThemeToggleButton({ strings }: { strings: ShellStrings }) {
  const call = useUiCall();
  const registry = useCommandRegistry();
  const theme = useThemeMode();
  const next: ThemeMode = theme === "dark" ? "light" : "dark";
  return (
    <IconButton
      icon={CHOICE_ICONS[next]}
      label={next === "light" ? strings.switchToLight : strings.switchToDark}
      disabledReason={toolReason(registry, strings, "ui.theme.set", { mode: next })}
      className="shrink-0"
      onClick={() => void call("ui.theme.set", { mode: next })}
    />
  );
}

/**
 * The workspace header at the top of the navigation panel (spec 05-shell §2.3): the root card's
 * title as a menu button that opens the same workspace menu.
 */
export function WorkspaceHeaderMenu(props: WorkspaceMenuProps) {
  const { strings } = props;
  const [dialog, onManageWorkspaces] = useManageWorkspaces(strings);
  const { entries, describedBy } = useWorkspaceMenu({ ...props, onManageWorkspaces });
  const rootTitle = useWorkspaceTree().title;
  return (
    <>
      <MenuButton
        menuLabel={strings.workspaceMenu}
        entries={entries}
        fitBelow
        className={WIDE_MENU}
        {...describedBy}
      >
        {(trigger) => (
          <button
            type="button"
            {...trigger}
            aria-label={fill(strings.workspaceMenuOf, { title: rootTitle })}
            title={rootTitle}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm font-semibold text-foreground transition-colors",
              hoverSurface,
              focusRing,
            )}
          >
            <span className="min-w-0 truncate">{rootTitle}</span>
            <ChevronsUpDown
              size={14}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground"
            />
          </button>
        )}
      </MenuButton>
      {dialog}
    </>
  );
}
