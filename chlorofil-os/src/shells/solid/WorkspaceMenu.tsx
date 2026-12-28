/**
 * The workspace menu's button (spec 05-shell §1.3, 10-shell-conformance §3.9 "Workspace menu"), as
 * the React shell's `WorkspaceMenu` and `WorkspaceHeaderMenu`: `[⋯]` (`Ellipsis`) in the stage
 * title bar (`cards`) or the top bar (`classic`), or with `header` the panel's workspace header,
 * the root card's title as a menu button ("Workspace menu: {title}"). Either opens the same menu
 * (workspaceMenu.ts `useWorkspaceMenu`), end-aligned under `[⋯]`, as tall as the room below
 * allows, two columns wide from `sm`.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { useWorkspace } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { focusRing, hoverSurface, workspaceMenuWidth } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";
import { useMenuButton } from "./menu";
import type { SolidShell } from "./shell";
import { useWorkspaceMenu } from "./workspaceMenu";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { PopupMenu } from "./PopupMenu";

const HEADER_CLASS = cn(
  "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm font-semibold text-foreground transition-colors",
  hoverSurface,
  focusRing,
);

export function WorkspaceMenu(props: {
  shell: SolidShell;
  header?: boolean | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const rootTitle = useWorkspace(shell.context.store, (state) => state.tree.title);
  const button = useMenuButton();
  const menu = useWorkspaceMenu(shell, () => !!button.open());
  const marker = { [WORKSPACE_MENU_BUTTON_ATTR]: "" };
  const opened = () => {
    const focus = button.open();
    const opener = button.opener();
    return focus && opener ? { focus, opener } : null;
  };
  return (
    <>
      <Show
        when={props.header}
        fallback={
          <IconButton
            {...button.aria()}
            {...marker}
            icon="ellipsis"
            label={strings.workspaceMenu}
            buttonClass="shrink-0"
            resolver={shell.iconResolver}
            onPress={button.onClick}
            on:keydown={button.onKeyDown}
          />
        }
      >
        <button
          type="button"
          {...button.aria()}
          aria-label={fill(strings.workspaceMenuOf, { title: rootTitle() })}
          title={rootTitle()}
          class={HEADER_CLASS}
          on:click={button.onClick}
          on:keydown={button.onKeyDown}
        >
          <span class="min-w-0 truncate">{rootTitle()}</span>
          <Icon
            icon={{ name: "chevrons-up-down" }}
            px={14}
            iconClass="shrink-0 text-muted-foreground"
            resolver={shell.iconResolver}
          />
        </button>
      </Show>
      <Show when={opened()} keyed>
        {(open) => (
          <PopupMenu
            id={button.id}
            label={strings.workspaceMenu}
            entries={menu().entries}
            anchor={open.opener}
            align={props.header ? "start" : "end"}
            initialFocus={open.focus}
            describedBy={menu().describedBy}
            fitBelow
            menuClass={workspaceMenuWidth}
            opener={open.opener}
            resolver={shell.iconResolver}
            onClose={() => {
              button.close();
            }}
          />
        )}
      </Show>
    </>
  );
}
