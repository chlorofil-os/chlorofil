<script lang="ts">
  /**
   * One navigation panel tree (spec 05-shell §2.3, 10-shell-conformance §3.4; WAI-ARIA APG tree
   * view): Pinned, Recent (flat) or Cards (the hierarchy, multi-selectable). 32px rows (44px on
   * coarse pointers) with the chevron (pointer-only, hidden from the accessibility tree), the type
   * icon, the title (the home path as tooltip, never a number), the summary badge and the hover
   * `⋮` (pointer-only too). The tab stop, the keys, the clicks, the card menu's entry points and
   * the selection are panel.svelte.ts `useNavTree`'s.
   */
  import type { CardId, PanelSection, TreeRow } from "@/core";
  import { cn } from "@/lib/cn";
  import {
    summaryBadge,
    summaryBadgeTone,
    TREE_CONTROL_ICON,
    treeChevron,
    treeChevronSpace,
    treeList,
    treeRowMenu,
  } from "@/shell-common/classes";
  import { NAV_TREE_IDS } from "@/shell-common/tree";
  import { useNavTree } from "./panel.svelte";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";

  let {
    shell,
    section,
    label,
    rows,
    activate,
  }: {
    shell: SvelteShell;
    section: PanelSection;
    label: string;
    rows: readonly TreeRow[];
    activate: (id: CardId) => void;
  } = $props();
  let list: HTMLElement | undefined = $state();
  const tree = useNavTree(
    shell,
    section,
    () => list,
    () => rows,
    (id) => activate(id),
  );
  const chevron = { name: "chevron-right" };
  const dots = { name: "ellipsis-vertical" };
  const onChevron = (event: MouseEvent, id: CardId) => {
    event.stopPropagation();
    tree.onChevron(id);
  };
</script>

<div
  id={NAV_TREE_IDS[section]}
  bind:this={list}
  role="tree"
  aria-label={label}
  aria-multiselectable={tree.multiselect ? "true" : undefined}
  class={treeList}
>
  {#each tree.rows as r (r.id)}
    <div
      role="treeitem"
      data-tree-id={r.id}
      aria-level={r.row.level}
      aria-setsize={r.row.setSize}
      aria-posinset={r.row.posInSet}
      aria-expanded={r.expanded}
      aria-current={r.current}
      aria-selected={r.selected}
      title={r.homePath}
      tabindex={r.tabindex}
      style:padding-left={r.indent}
      class={r.className}
      onclick={(event) => tree.onClick(event, r.id)}
      onkeydown={(event) => tree.onKeydown(event, r.id)}
      oncontextmenu={(event) => tree.onContextmenu(event, r.id)}
      onfocus={() => tree.onFocusRow(r.id)}
    >
      {#if r.toggles}
        <span
          aria-hidden="true"
          data-tree-chevron=""
          class={treeChevron}
          onclick={(event) => onChevron(event, r.id)}
        >
          <Icon
            icon={chevron}
            px={TREE_CONTROL_ICON}
            iconClass={cn("transition-transform", r.open && "rotate-90")}
            resolver={shell.iconResolver}
          />
        </span>
      {:else}
        <span aria-hidden="true" class={treeChevronSpace}></span>
      {/if}
      <Icon
        icon={r.icon}
        px={16}
        iconClass="shrink-0 text-muted-foreground"
        resolver={shell.iconResolver}
      />
      <span class={cn("min-w-0 flex-1 truncate", r.inBin && "text-muted-foreground")}
        >{r.title}{#if r.inBin}<span class="ml-1.5 text-xs leading-4">· {r.inBin}</span>{/if}</span
      >
      {#if r.badge}
        <span
          data-summary-badge=""
          title={r.badge.text}
          class={cn(summaryBadge, summaryBadgeTone[r.badge.tone])}>{r.badge.text}</span
        >
      {/if}
      <span
        aria-hidden="true"
        tabindex="-1"
        data-row-menu=""
        class={treeRowMenu}
        onclick={(event) => tree.onDots(event, r.id)}
      >
        <Icon icon={dots} px={TREE_CONTROL_ICON} resolver={shell.iconResolver} />
      </span>
    </div>
  {/each}
</div>
