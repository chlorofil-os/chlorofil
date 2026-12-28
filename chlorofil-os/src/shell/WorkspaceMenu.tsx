import { useId, useState } from "react";
import { ChevronsUpDown, Ellipsis, Moon, Sun } from "lucide-react";
import { ASSISTANT_TYPE, type ThemeMode } from "@/core";
import { resolveIcon } from "@/components/icons";
import { IconButton, type MenuEntry, MenuButton } from "@/components/ui";
import {
  useCommandRegistry,
  usePanelView,
  useWorkspace,
  useWorkspaceStore,
  useShellLayout,
  useSyncStatus,
  useThemeMode,
  useThemePreference,
  useToolList,
  useUiCall,
} from "@/bindings/react";
import { focusRing, hoverSurface, workspaceMenuWidth } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { modKeyHint, modKeyShortcut } from "@/lib/dom";
import { SyncIndicator } from "./SyncIndicator";
import { toolReason } from "@/shell-common/controls";
import { fill, syncStatusText } from "@/shell-common/strings";
import {
  assistantDocked,
  SYNC_STATUS_ICONS,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "@/shell-common/workspaceMenu";
import { useShellModel } from "@/state/shellModel";
import { ManageWorkspacesDialog } from "./ManageWorkspacesDialog";
import { useWorkspacesHandle } from "./useWorkspacesHandle";

/** Marks the `[⋯]` button so the shell can return keyboard focus to it after a layout switch. */
export const WORKSPACE_MENU_BUTTON_ATTR = "data-workspace-menu-button";

/**
 * The workspace menu (spec 05-shell §1.2): shell-common's groups in two columns over the save
 * status, which is an item that opens the conflict dialog while conflicts are listed. `header`: its
 * button is the root card's title at the top of the navigation panel (§2.3), else `[⋯]`.
 */
export function WorkspaceMenu({ header = false }: { header?: boolean }) {
  const { actions, layout, panel, onConflicts } = useShellModel();
  const { strings } = actions.config;
  const [managing, setManaging] = useState<"list" | "create" | null>(null);
  const registry = useCommandRegistry();
  const store = useWorkspaceStore();
  const { root } = useWorkspacesHandle();
  const rootTitle = useWorkspace((state) => state.tree.title);
  const current = useShellLayout(layout);
  const theme = useThemePreference();
  const panelOpen = usePanelView(panel.state).open;
  useToolList("ui");
  const statusId = useId();
  const sync = useSyncStatus();
  const conflicted = sync.state === "conflict";
  const groups = (): MenuEntry[] => {
    const { directory, active, tenants, activeTenant, me } = root.getState();
    return workspaceMenuGroups({
      registry,
      strings,
      theme,
      layout: current,
      layoutOptions: layout,
      panelOpen,
      assistantOpen: assistantDocked(store.getState(), ASSISTANT_TYPE),
      tree: () => store.getState().tree,
      workspaces: {
        directory,
        active,
        manage: (create) => setManaging(create ? "create" : "list"),
        tenants,
        activeTenant,
        me,
      },
    }).map(
      (group): MenuEntry => ({
        kind: "group",
        key: group.key,
        label: group.label,
        entries: group.items.map(
          ({ icon, modKey, checked, checkbox, ...item }): MenuEntry => ({
            kind: "item",
            ...item,
            ...(icon ? { icon: resolveIcon({ name: icon }) } : {}),
            ...(checked === undefined
              ? {}
              : { role: checkbox ? "menuitemcheckbox" : "menuitemradio", checked }),
            ...(modKey
              ? { shortcut: { label: modKeyHint(modKey), aria: modKeyShortcut(modKey) } }
              : {}),
          }),
        ),
      }),
    );
  };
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
          icon: resolveIcon({ name: SYNC_STATUS_ICONS.conflict }),
          onSelect: onConflicts,
        }
      : {
          kind: "note",
          key: "status",
          content: <SyncIndicator strings={strings} id={statusId} className="gap-2" />,
        },
  ];
  return (
    <>
      <MenuButton
        menuLabel={strings.workspaceMenu}
        entries={entries}
        align={header ? "start" : "end"}
        fitBelow
        className={workspaceMenuWidth}
        {...(conflicted ? {} : { describedBy: statusId })}
      >
        {(trigger) =>
          header ? (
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
          ) : (
            <IconButton
              {...trigger}
              icon={Ellipsis}
              label={strings.workspaceMenu}
              className="shrink-0"
              {...{ [WORKSPACE_MENU_BUTTON_ATTR]: "" }}
            />
          )
        }
      </MenuButton>
      {managing ? (
        <ManageWorkspacesDialog
          key={managing}
          create={managing === "create"}
          config={actions.config}
          onClose={() => setManaging(null)}
        />
      ) : null}
    </>
  );
}

/**
 * Theme toggle in the `classic` top bar (spec 05-shell §1.2): names and shows the theme it switches
 * to, `Sun` while dark, `Moon` while light.
 */
export function ThemeToggleButton() {
  const { strings } = useShellModel().actions.config;
  const call = useUiCall();
  const registry = useCommandRegistry();
  const theme = useThemeMode();
  const next: ThemeMode = theme === "dark" ? "light" : "dark";
  return (
    <IconButton
      icon={next === "light" ? Sun : Moon}
      label={next === "light" ? strings.switchToLight : strings.switchToDark}
      disabledReason={toolReason(registry, strings, "ui.theme.set", { mode: next })}
      className="shrink-0"
      onClick={() => void call("ui.theme.set", { mode: next })}
    />
  );
}
