<script lang="ts">
  /**
   * One tab tile in `TabsLayout.svelte` (spec 03-views §3.1, 10-shell-conformance §3.6, DS §3.12):
   * type icon, subtle number, title, close button; right-click / Shift+F10 / long-press open the
   * shown card's menu, and drag reorders the strip.
   */
  import { cn } from "@/lib/cn";
  import {
    badge,
    badgeTone,
    nestRing,
    tabCloseButton,
    tabItem,
    tabItemActive,
  } from "@/shell-common/classes";
  import { typeIconRef } from "@/shell-common/icons";
  import type { TabItem } from "@/shell-common/tabsLayout";
  import { useTileDrag } from "./drag.svelte";
  import type { SvelteShell } from "./shell";
  import { contextMenuHandlers } from "./toolbar.svelte";
  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";

  let {
    shell,
    tab,
    id,
    panelId,
    number,
    onactivate,
    onclose,
  }: {
    shell: SvelteShell;
    tab: TabItem;
    id: string;
    panelId: string;
    number: string;
    onactivate: (tab: TabItem) => void;
    onclose: (tab: TabItem) => void;
  } = $props();
  const { strings } = shell.context.config;
  const menu = contextMenuHandlers(shell, () => tab.targetId);
  const drag = useTileDrag(shell, () => tab.id);
  const iconRef = $derived(typeIconRef(tab.targetNode));
</script>

<div
  {id}
  role="tab"
  data-card-id={tab.targetId}
  data-layout-item={tab.id}
  aria-selected={tab.active ? "true" : "false"}
  aria-controls={panelId}
  tabindex={tab.active ? 0 : -1}
  draggable={drag.movable}
  data-dragging={drag.dragging ? "true" : undefined}
  {...menu}
  {...drag.listeners}
  class={cn(tabItem, tab.active && tabItemActive, drag.nesting && nestRing)}
  onclick={() => onactivate(tab)}
>
  <Icon icon={iconRef} px={16} iconClass="shrink-0" resolver={shell.iconResolver} />
  {#if number}
    <span data-card-number="" class={cn(badge, badgeTone.subtle)}>{number}</span>
  {/if}
  <span class="min-w-0 truncate">{tab.title}</span>
  <IconButton
    icon="x"
    size="xs"
    label={strings.closeTab}
    tabindex={-1}
    data-tab-close=""
    buttonClass={tabCloseButton}
    resolver={shell.iconResolver}
    onclick={(event) => {
      event.stopPropagation();
      onclose(tab);
    }}
  />
</div>
