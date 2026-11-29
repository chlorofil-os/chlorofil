<script lang="ts">
  /**
   * The `tabs` layout (spec 03-views §3.1, 10-shell-conformance §3.6, plan decisions 245–247):
   * a tablist strip with roving tabindex, close buttons, Plus new-tab button and "+N" overflow,
   * and the active child's full view (or thumbnail if leaf) in the tabpanel.
   */
  import {
    DOCK_TYPE,
    isLeafType,
    type LayoutSpec,
    selectDisplayNumber,
    selectNode,
  } from "@/core";
  import { controllerState } from "@/bindings/svelte";
  import { cn } from "@/lib/cn";
  import {
    badge,
    badgeTone,
    TABS_LAYOUT_HOST,
    tabItem,
    tabListStrip,
    tabMeasureRow,
    tabMoreButton,
    tabPanel,
    tabsCard,
  } from "@/shell-common/classes";
  import { toolbarModel } from "@/shell-common/controls";
  import { typeIconRef } from "@/shell-common/icons";
  import { runLayoutCall } from "@/shell-common/layouts";
  import type { MenuEntry } from "@/shell-common/menuEntries";
  import { fill } from "@/shell-common/strings";
  import {
    activateTabCall,
    closeTabCalls,
    nextTabId,
    partitionTabs,
    type TabItem,
    tabsModelOf,
    tabsThatFit,
  } from "@/shell-common/tabsLayout";
  import { useMenuButton } from "./menu.svelte";
  import { cardTypesCurrent, toolsCurrent, workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import AddButton from "./AddButton.svelte";
  import CardLayout from "./CardLayout.svelte";
  import CardView from "./CardView.svelte";
  import Icon from "./Icon.svelte";
  import PopupMenu from "./PopupMenu.svelte";
  import TabTile from "./TabTile.svelte";

  let {
    shell,
    ownerId,
    spec,
    docked = false,
  }: {
    shell: SvelteShell;
    ownerId: string;
    spec: LayoutSpec;
    docked?: boolean;
  } = $props();
  const { store, registry, config } = shell.context;
  const { strings } = config;
  const workspace = workspaceCurrent(store, (state) => state.tree);
  const tree = $derived(workspace.current);
  const tools = toolsCurrent(registry);
  const revision = cardTypesCurrent();
  const shareOpens = controllerState(shell.actions, (now) => now.shareOpens);
  const owner = $derived(selectNode(tree, ownerId));
  const model = $derived(owner ? tabsModelOf(tree, owner) : null);
  const items = $derived(model?.items ?? []);
  const addModel = $derived.by(() => {
    void tools.current;
    void revision.current;
    void shareOpens.current;
    if (!owner || owner.type === DOCK_TYPE || spec.options?.newTab === false) return null;
    const add = toolbarModel(registry, strings, owner, "full", shell.actions.shareTool()).add;
    return add.shown ? add : null;
  });
  const baseId = $props.id();
  const panelId = `${baseId}-panel`;
  let stripRef: HTMLElement | undefined = $state();
  let measureRef: HTMLElement | undefined = $state();
  let addRef: HTMLElement | undefined = $state();
  let maxVisible = $state(Number.POSITIVE_INFINITY);
  let pendingAdd = $state.raw<ReadonlySet<string> | null>(null);
  const partitioned = $derived(partitionTabs(items, maxVisible));
  const visible = $derived(partitioned.visible);
  const overflow = $derived(partitioned.overflow);
  const bare = $derived(owner?.type === DOCK_TYPE && items.length === 1);
  const activeTabElId = $derived(
    model?.activeItem ? `${baseId}-tab-${model.activeItem.id}` : undefined,
  );

  $effect(() => {
    void items;
    void addModel;
    const strip = stripRef;
    const row = measureRef;
    if (!strip || !row) return;
    const measure = () => {
      const cells = Array.from(row.children) as HTMLElement[];
      const more = cells.pop();
      const style = getComputedStyle(strip);
      const gap = parseFloat(style.columnGap) || 0;
      const plus = addRef ? addRef.offsetWidth + gap : 0;
      const available =
        strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - plus;
      maxVisible = tabsThatFit(
        cells.map((c) => c.offsetWidth),
        available,
        (more?.offsetWidth ?? 0) + gap,
        gap,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(strip);
    return () => ro.disconnect();
  });

  $effect(() => {
    const before = pendingAdd;
    const fresh = before && owner ? items.find((it) => !before.has(it.id)) : undefined;
    if (!fresh || !owner) return;
    pendingAdd = null;
    void runLayoutCall(registry, strings, activateTabCall(owner, fresh));
  });

  const onActivate = (tab: TabItem) => {
    if (owner) void runLayoutCall(registry, strings, activateTabCall(owner, tab));
  };
  const onClose = (tab: TabItem) => {
    if (!owner) return;
    const current = owner;
    void (async () => {
      for (const call of closeTabCalls(current, tab)) {
        if (!(await runLayoutCall(registry, strings, call))) return;
      }
    })();
  };
  const onAdd = () => {
    pendingAdd = new Set(items.map((it) => it.id));
  };
  const onKeydown = (e: KeyboardEvent) => {
    const target =
      e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('[role="tab"]') : null;
    if (!target) return;
    const currentId = target.getAttribute("data-layout-item");
    if (!currentId) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prevId = nextTabId(visible, currentId, "prev");
      if (prevId) stripRef?.querySelector<HTMLElement>(`[data-layout-item="${prevId}"]`)?.focus();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const nextId = nextTabId(visible, currentId, "next");
      if (nextId) stripRef?.querySelector<HTMLElement>(`[data-layout-item="${nextId}"]`)?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      const homeId = nextTabId(visible, currentId, "home");
      if (homeId) stripRef?.querySelector<HTMLElement>(`[data-layout-item="${homeId}"]`)?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const endId = nextTabId(visible, currentId, "end");
      if (endId) stripRef?.querySelector<HTMLElement>(`[data-layout-item="${endId}"]`)?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      if (e.target instanceof HTMLElement && e.target.closest("[data-tab-close]")) return;
      e.preventDefault();
      const tab = visible.find((t) => t.id === currentId);
      if (tab) onActivate(tab);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const tab = visible.find((t) => t.id === currentId);
      if (tab) onClose(tab);
    }
  };

  const moreButton = useMenuButton();
  const moreEntries = (): MenuEntry[] =>
    overflow.map((tab) => ({
      kind: "item",
      key: tab.id,
      label: tab.title,
      onSelect: () => onActivate(tab),
    }));
</script>

<div class={owner?.type === DOCK_TYPE ? TABS_LAYOUT_HOST : tabsCard}>
  {#if !bare}
    <div
      bind:this={stripRef}
      role="tablist"
      data-tab-strip=""
      aria-orientation="horizontal"
      class={tabListStrip}
      onkeydown={onKeydown}
    >
      {#each visible as tab (tab.id)}
        <TabTile
          {shell}
          {tab}
          id={`${baseId}-tab-${tab.id}`}
          {panelId}
          number={selectDisplayNumber(tree, tab.targetId)}
          onactivate={onActivate}
          onclose={onClose}
        />
      {/each}
      {#if addModel && owner}
        <span bind:this={addRef} class="mb-1 shrink-0">
          <AddButton
            size="xs"
            {shell}
            node={owner}
            label={addModel.label}
            types={addModel.types}
            reason={addModel.reason}
            {onAdd}
          />
        </span>
      {/if}
      {#if overflow.length > 0}
        <button
          type="button"
          {...moreButton.aria}
          aria-label={fill(strings.tabsMore, { n: overflow.length })}
          data-tab-more={overflow.length}
          class={tabMoreButton}
          onclick={moreButton.onClick}
          onkeydown={moreButton.onKeydown}
        >
          +{overflow.length}
        </button>
        {#if moreButton.open && moreButton.opener}
          <PopupMenu
            id={moreButton.id}
            label={fill(strings.tabsMore, { n: overflow.length })}
            entries={moreEntries()}
            anchor={moreButton.opener}
            initialFocus={moreButton.open}
            opener={moreButton.opener}
            resolver={shell.iconResolver}
            onclose={() => moreButton.close()}
          />
        {/if}
      {/if}
      <div bind:this={measureRef} aria-hidden="true" class={tabMeasureRow}>
        {#each items as tab (tab.id)}
          {@const num = selectDisplayNumber(tree, tab.targetId)}
          <span class={tabItem}>
            <Icon
              icon={typeIconRef(tab.targetNode)}
              px={16}
              iconClass="shrink-0"
              resolver={shell.iconResolver}
            />
            {#if num}
              <span class={cn(badge, badgeTone.subtle)}>{num}</span>
            {/if}
            <span class="min-w-0 truncate">{tab.title}</span>
            <span class="-mr-1 h-6 w-6 shrink-0"></span>
          </span>
        {/each}
        <span class={tabMoreButton}>+{items.length}</span>
      </div>
    </div>
  {/if}

  <div
    id={panelId}
    role={bare ? undefined : "tabpanel"}
    aria-labelledby={bare ? undefined : activeTabElId}
    tabindex={bare ? undefined : 0}
    data-tab-panel={model?.activeTargetId ?? ""}
    class={tabPanel}
  >
    {#if model?.activeTargetNode}
      {@const activeNode = model.activeTargetNode}
      {#key activeNode.id}
        <CardView
          {shell}
          node={activeNode}
          size={isLeafType(activeNode.type) ? "thumbnail" : "full"}
        >
          {#snippet layout(innerSpec)}
            <CardLayout {shell} ownerId={activeNode.id} spec={innerSpec} {docked} />
          {/snippet}
        </CardView>
      {/key}
    {:else}
      <div class="py-8 text-center text-sm text-muted-foreground">{strings.containerEmpty}</div>
    {/if}
  </div>
</div>
