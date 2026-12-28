import { useId, useState } from "react";
import { ChevronsUpDown, Ellipsis, Moon, Sun } from "lucide-react";
import type { ThemeMode } from "@/core";
import { IconButton, MenuButton } from "@/components/ui";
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
import { toolReason } from "@/shell-common/controls";
import { fill } from "@/shell-common/strings";
import { WORKSPACE_MENU_BUTTON_ATTR, workspaceMenuView } from "@/shell-common/workspaceMenuEntries";
import { useShellModel } from "@/state/shellModel";
import { ManageWorkspacesDialog } from "./ManageWorkspacesDialog";
import { useWorkspacesHandle } from "./useWorkspacesHandle";

/**
 * The workspace menu (spec 05-shell §1.2; workspaceMenuEntries.ts). `header`: its button is the root
 * card's title at the top of the navigation panel (§2.3), else `[⋯]`.
 */
export function WorkspaceMenu({ header = false }: { header?: boolean }) {
  const { actions, layout, panel, onConflicts } = useShellModel();
  const { strings } = actions.config;
  const [managing, setManaging] = useState<"list" | "create" | null>(null);
  const registry = useCommandRegistry();
  const store = useWorkspaceStore();
  const workspaces = useWorkspacesHandle();
  const rootTitle = useWorkspace((state) => state.tree.title);
  const conflicted = useSyncStatus().state === "conflict";
  useShellLayout(layout);
  useThemePreference();
  usePanelView(panel.state);
  useToolList("ui");
  const statusId = useId();
  const entries = () =>
    workspaceMenuView(
      {
        context: { store, registry, layout, config: actions.config },
        panel,
        dialogs: { showConflicts: onConflicts },
        manageWorkspaces: { set: setManaging },
        workspaces,
      },
      statusId,
    ).entries;
  return (
    <>
      <MenuButton
        menuLabel={strings.workspaceMenu}
        entries={entries}
        align={header ? "start" : "end"}
        fitBelow
        className={workspaceMenuWidth}
        describedBy={conflicted ? undefined : statusId}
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
