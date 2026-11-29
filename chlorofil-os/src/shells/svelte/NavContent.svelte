<script lang="ts">
  /**
   * The navigation panel's contents (spec 05-shell §2.3), as the React shell's `PanelContent`: a
   * `<nav>` named `workspaceNav` with the workspace header (the root's title opening the
   * workspace menu), Hide ("Keep panel open" during a peek), "Jump to…" (`ui.switcher.open`),
   * then the Pinned and Recent sections (hidden while empty) and Cards, each a collapsible tree.
   * Choosing a row is the panel controller's `activate`, a zoom through the stage controller's
   * `navigate`. Cards follows the registered types too (leaf types are no rows).
   */
  import {
    type CardId,
    type PanelView,
    selectPinnedRows,
    selectRecentRows,
    selectVisibleTreeRows,
  } from "@/core";
  import { cn } from "@/lib/cn";
  import { modKeyHint, modKeyShortcut } from "@/lib/dom";
  import { focusRing, scrollArea } from "@/shell-common/classes";
  import { callUi } from "@/shell-common/controller";
  import { jumpLabel } from "@/shell-common/strings";
  import { cardTypesCurrent, workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";
  import NavSection from "./NavSection.svelte";
  import NavTree from "./NavTree.svelte";
  import WorkspaceMenu from "./WorkspaceMenu.svelte";

  let { shell, view }: { shell: SvelteShell; view: PanelView } = $props();
  const { context, panel, stage } = shell;
  const { strings } = context.config;
  const { store } = context;
  const tree = workspaceCurrent(store, (state) => state.tree);
  const expandedRows = workspaceCurrent(store, (state) => state.ui.expandedRows);
  const pinned = workspaceCurrent(store, selectPinnedRows);
  const recent = workspaceCurrent(store, selectRecentRows);
  const collapsed = workspaceCurrent(store, (state) => state.ui.collapsedSections);
  const revision = cardTypesCurrent();
  const cards = $derived.by(() => {
    void revision.current;
    return selectVisibleTreeRows(tree.current, expandedRows.current);
  });
  const isCollapsed = (section: "pinned" | "recent" | "cards") =>
    collapsed.current?.includes(section) ?? false;
  const activate = (id: CardId) => panel.activate(id, (to) => stage.navigate(to));
  const jump = () => void callUi(context, "ui.switcher.open");
  const search = { name: "search" };
  const jumpClass = cn(
    "flex w-full items-center gap-2 rounded-sm border border-border bg-background px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
    focusRing,
  );
</script>

<nav aria-label={strings.workspaceNav} class="flex min-h-0 flex-1 flex-col">
  <div class="flex shrink-0 items-center gap-1 px-2 pt-2">
    <WorkspaceMenu {shell} header />
    {#if view.peek}
      <IconButton
        icon="panel-left-open"
        label={strings.keepPanelOpen}
        resolver={shell.iconResolver}
        onclick={() => panel.toggle(true)}
      />
    {:else}
      <IconButton
        icon="panel-left-close"
        label={strings.hidePanel}
        resolver={shell.iconResolver}
        onclick={() => panel.toggle(false)}
      />
    {/if}
  </div>
  <div class="shrink-0 px-2 py-2">
    <button
      type="button"
      aria-label={jumpLabel(strings)}
      aria-keyshortcuts={modKeyShortcut("K")}
      class={jumpClass}
      onclick={jump}
    >
      <Icon icon={search} px={14} iconClass="shrink-0" resolver={shell.iconResolver} />
      <span class="min-w-0 flex-1 truncate text-left">{strings.jumpShort}</span>
      <kbd aria-hidden="true" class="shrink-0 font-sans text-xs">{modKeyHint("K")}</kbd>
    </button>
  </div>
  <div class={cn("min-h-0 flex-1 overflow-y-auto mr-2 px-1 pb-2", scrollArea)}>
    {#if pinned.current.length > 0}
      <NavSection
        {shell}
        section="pinned"
        title={strings.pinnedSection}
        collapsed={isCollapsed("pinned")}
      >
        <NavTree
          {shell}
          section="pinned"
          label={strings.pinnedSection}
          rows={pinned.current}
          {activate}
        />
      </NavSection>
    {/if}
    {#if recent.current.length > 0}
      <NavSection
        {shell}
        section="recent"
        title={strings.recentSection}
        collapsed={isCollapsed("recent")}
      >
        <NavTree
          {shell}
          section="recent"
          label={strings.recentSection}
          rows={recent.current}
          {activate}
        />
      </NavSection>
    {/if}
    <NavSection {shell} section="cards" title={strings.cardsSection} collapsed={isCollapsed("cards")}>
      <NavTree {shell} section="cards" label={strings.cardsSection} rows={cards} {activate} />
    </NavSection>
  </div>
</nav>
