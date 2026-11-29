<script lang="ts">
  /**
   * One `list` row or leaf row (spec 03-views §3.1, decision 156), as the React shell's
   * `LayoutRow`: an `option` of the rows' listbox (`data-layout-item`, a shell frame
   * `data-chlorofil-card`) with the type icon, the title (its Open button, `workspace.nav.focus`),
   * the summary badge, then the summary line, or for a leaf its thumbnail view embedded in the
   * row; a query's match shows its location, a bin item its facts (`binDetails`, decision 198). It
   * holds the roving tab stop while active; the card menu opens from `⋮`, right-click, Shift+F10
   * and long-press.
   */
  import { selectReadOnly } from "@/core";
  import { binDetails } from "@/shell-common/binFacts";
  import { layoutRow, layoutRowTitle } from "@/shell-common/classes";
  import { typeIconRef } from "@/shell-common/icons";
  import type { LayoutItem } from "@/shell-common/layouts";
  import { type LayoutSelection, rowEvents } from "./layouts.svelte";
  import { workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import CardMenuButton from "./CardMenuButton.svelte";
  import CardView from "./CardView.svelte";
  import Icon from "./Icon.svelte";
  import SummaryBadge from "./SummaryBadge.svelte";

  let {
    shell,
    item,
    selection,
    query = false,
  }: {
    shell: SvelteShell;
    item: LayoutItem;
    selection: LayoutSelection;
    query?: boolean;
  } = $props();
  const { strings } = shell.context.config;
  const id = item.id;
  const readOnly = workspaceCurrent(shell.context.store, (state) => selectReadOnly(state, id));
  const open = () => shell.actions.focus(item.id);
  const events = rowEvents(shell, selection, () => item.id, open);
  const selected = $derived(selection.selected.includes(item.id));
  const tabbable = $derived(selection.active === item.id);
  const line = $derived(item.read.summary.text ?? item.read.summary.status?.label ?? "");
  const facts = $derived(item.bin ? binDetails(strings, item.bin.item, item.bin.archive) : "");
  const onTitle = (event: MouseEvent) => {
    event.stopPropagation();
    open();
  };
</script>

<div
  role="option"
  aria-selected={selected ? "true" : "false"}
  aria-label={item.read.meta.title}
  data-layout-item={item.id}
  data-query-item={query ? item.id : undefined}
  data-chlorofil-card={item.id}
  data-leaf={item.leaf ? "" : undefined}
  data-readonly={readOnly.current ? "" : undefined}
  tabindex={tabbable ? 0 : -1}
  class={layoutRow(selected)}
  {...events}
>
  <Icon
    icon={typeIconRef(item.node)}
    px={16}
    iconClass="mt-0.5 shrink-0 text-muted-foreground"
    resolver={shell.iconResolver}
  />
  <div class="flex min-w-0 flex-1 flex-col gap-1">
    <div class="flex min-w-0 items-center gap-2">
      <button type="button" tabindex="-1" class={layoutRowTitle} onclick={onTitle}>
        {item.read.meta.title}
      </button>
      <SummaryBadge summary={item.read.summary} />
    </div>
    {#if query && item.read.location}
      <p class="truncate text-xs text-muted-foreground" title={item.read.location}>
        {item.read.location}
      </p>
    {/if}
    {#if facts}
      <p data-bin-facts="" class="truncate text-xs text-muted-foreground" title={facts}>
        {facts}
      </p>
    {/if}
    {#if item.leaf}
      <div class="flex min-h-0 flex-col text-sm">
        <CardView {shell} node={item.node} size="thumbnail" />
      </div>
    {:else if line}
      <p class="line-clamp-2 break-words text-xs text-muted-foreground">{line}</p>
    {/if}
  </div>
  <CardMenuButton {shell} cardId={item.id} size="xs" />
</div>
