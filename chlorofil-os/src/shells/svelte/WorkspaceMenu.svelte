<script lang="ts">
  /**
   * The workspace menu's button (spec 05-shell §1.3, 10-shell-conformance §3.9 "Workspace menu"),
   * as the React shell's `WorkspaceMenu` and `WorkspaceHeaderMenu`: `[⋯]` (`Ellipsis`) in the
   * stage title bar (`cards`) or the top bar (`classic`), or with `header` the panel's workspace
   * header, the root card's title as a menu button ("Workspace menu: {title}"). Either opens the
   * same menu (workspaceMenu.svelte.ts `useWorkspaceMenu`), end-aligned under `[⋯]`, as tall as
   * the room below allows, two columns wide from `sm`.
   */
  import { cn } from "@/lib/cn";
  import { focusRing, hoverSurface, workspaceMenuWidth } from "@/shell-common/classes";
  import { fill } from "@/shell-common/strings";
  import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";
  import { workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import { useMenuButton } from "./menu.svelte";
  import { useWorkspaceMenu } from "./workspaceMenu.svelte";
  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";
  import PopupMenu from "./PopupMenu.svelte";

  let { shell, header = false }: { shell: SvelteShell; header?: boolean } = $props();
  const { strings } = shell.context.config;
  const rootTitle = workspaceCurrent(shell.context.store, (state) => state.tree.title);
  const menu = useWorkspaceMenu(shell);
  const button = useMenuButton();
  const chevrons = { name: "chevrons-up-down" };
  const marker = { [WORKSPACE_MENU_BUTTON_ATTR]: "" };
  const headerClass = cn(
    "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm font-semibold text-foreground transition-colors",
    hoverSurface,
    focusRing,
  );
</script>

{#if header}
  <button
    type="button"
    {...button.aria}
    aria-label={fill(strings.workspaceMenuOf, { title: rootTitle.current })}
    title={rootTitle.current}
    class={headerClass}
    onclick={button.onClick}
    onkeydown={button.onKeydown}
  >
    <span class="min-w-0 truncate">{rootTitle.current}</span>
    <Icon
      icon={chevrons}
      px={14}
      iconClass="shrink-0 text-muted-foreground"
      resolver={shell.iconResolver}
    />
  </button>
{:else}
  <IconButton
    {...button.aria}
    {...marker}
    icon="ellipsis"
    label={strings.workspaceMenu}
    buttonClass="shrink-0"
    resolver={shell.iconResolver}
    onclick={button.onClick}
    onkeydown={button.onKeydown}
  />
{/if}
{#if button.open && button.opener}
  <PopupMenu
    id={button.id}
    label={strings.workspaceMenu}
    entries={menu.current.entries}
    anchor={button.opener}
    align={header ? "start" : "end"}
    initialFocus={button.open}
    describedBy={menu.current.describedBy}
    fitBelow
    menuClass={workspaceMenuWidth}
    opener={button.opener}
    resolver={shell.iconResolver}
    onclose={() => button.close()}
  />
{/if}
