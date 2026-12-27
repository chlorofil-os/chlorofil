<script lang="ts">
  /**
   * A shell-owned layout of a set of cards (spec 03-views §3, decision 154, 10-shell-conformance
   * §3.6), what `ctx.mountLayout` renders in the Svelte shell, as the React shell's `CardLayout`:
   * the items of the spec (shell-common `layoutSource`; the card's children or its query's
   * matches) as a grid of thumbnails (leaf cards as rows under it, decision 156; a bin's items
   * captioned with their facts, decision 198), every item as an icon cell (decision 209), list
   * rows, a table, a board, a calendar or a timeline; with `group`, a `data-layout-group` section
   * per group under its heading. Above them, while some of its items are selected, the bulk bar
   * (spec 03-views §3.3). Ctrl/Cmd- and Shift-clicks on any item select before the item sees them
   * (decision 201), in the layout's drawn order (`layoutOrder`). `docked`: the layout of the
   * docked card, its grid the dock's one column. `tileLimit`: how many child tiles the stage's
   * grid mounts now (a zoom's first render, spec 05-shell §10). Rules and models are
   * shell-common's (`layouts.ts`, `selection.ts`).
   */
  import { type LayoutSpec, selectNode } from "@/core";
  import { cn } from "@/lib/cn";
  import { layoutFrame, layoutGroupHeading, tabsLayoutFrame } from "@/shell-common/classes";
  import { layoutOrder, layoutSource, tableColumns, valueText } from "@/shell-common/layouts";
  import { layoutItemAt } from "@/shell-common/selection";
  import { useLayoutSelection, useTableSort } from "./layouts.svelte";
  import { workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import BulkBar from "./BulkBar.svelte";
  import LayoutBoard from "./LayoutBoard.svelte";
  import LayoutCalendar from "./LayoutCalendar.svelte";
  import LayoutItems from "./LayoutItems.svelte";
  import LayoutTimeline from "./LayoutTimeline.svelte";
  import TabsLayout from "./TabsLayout.svelte";

  let {
    shell,
    ownerId,
    spec,
    docked = false,
    tileLimit = Number.POSITIVE_INFINITY,
  }: {
    shell: SvelteShell;
    ownerId: string;
    spec: LayoutSpec;
    docked?: boolean;
    tileLimit?: number;
  } = $props();
  const { strings } = shell.context.config;
  const workspace = workspaceCurrent(shell.context.store, (now) => now);
  const state = $derived(workspace.current);
  const source = $derived(layoutSource(state, ownerId, spec));
  const table = useTableSort();
  const ordered = $derived(layoutOrder(state, source, spec, strings, table.sort));
  const selection = useLayoutSelection(shell, () => ordered, table);
  const label = $derived(selectNode(state.tree, ownerId)?.title ?? "");
  const query = $derived(spec.source !== "children");
  const grouped = $derived(spec.layout !== "canvas" && !!spec.options?.group);
  const columns = $derived(
    spec.layout === "table"
      ? tableColumns(state, source.items, spec.options, strings, !query)
      : [],
  );
  const onClickCapture = (event: MouseEvent) => {
    const root = event.currentTarget;
    if (!(root instanceof Element)) return;
    const id = layoutItemAt(event.composedPath(), root, ordered);
    if (id !== undefined) selection.onItemClick(event, id);
  };
</script>

<div
  data-layout={spec.layout}
  data-layout-tabs={spec.layout === "tabs" ? "" : undefined}
  data-layout-owner={ownerId}
  data-layout-count={source.items.length}
  class={cn(layoutFrame, spec.layout === "tabs" && tabsLayoutFrame)}
  onclickcapture={onClickCapture}
>
  {#if selection.selected.length > 0}
    <BulkBar {shell} {state} ids={selection.selected} />
  {/if}
  {#if spec.layout === "tabs"}
    <TabsLayout {shell} {ownerId} {spec} {docked} />
  {:else if spec.layout === "board"}
    <LayoutBoard {shell} {state} items={source.items} options={spec.options} />
  {:else if spec.layout === "calendar"}
    <LayoutCalendar
      {shell}
      {state}
      items={source.items}
      selected={selection.selected}
      options={spec.options}
    />
  {:else if spec.layout === "timeline"}
    <LayoutTimeline
      {shell}
      {state}
      items={source.items}
      selected={selection.selected}
      options={spec.options}
    />
  {:else if grouped}
    {#each source.groups as group (group.key)}
      <section data-layout-group={group.key} class="flex flex-col gap-2">
        <h3 class={layoutGroupHeading}>{valueText(state, group.value) || "—"}</h3>
        <LayoutItems
          {shell}
          {state}
          {ownerId}
          {spec}
          items={group.items}
          {label}
          {query}
          {selection}
          {columns}
        />
      </section>
    {/each}
  {:else}
    <LayoutItems
      {shell}
      {state}
      {ownerId}
      {spec}
      items={source.items}
      {label}
      {query}
      {selection}
      {columns}
      hostGrid={!query}
      {docked}
      {tileLimit}
    />
  {/if}
</div>
