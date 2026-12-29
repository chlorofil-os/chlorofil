<script lang="ts">
  /**
   * A child's row in a thumbnail's child preview: one Open button, or as a `table` row a `<tr>`
   * whose title cell's Open button covers the row. The row is a drop target whose top and bottom
   * edges reorder and whose middle nests, and a drag source while the card may move or copy.
   */
  import { cn } from "@/lib/cn";
  import { type ChildIcon, openChild } from "@/shell-common/childIcons";
  import {
    cardPreviewButton,
    cardPreviewCell,
    cardPreviewIcon,
    cardPreviewOpen,
    cardPreviewRow,
    cardPreviewRowButton,
    cardPreviewTableRow,
    cardPreviewTitle,
    cardPreviewTitleCell,
    childDangerRing,
    childNestRing,
    dangerIcon,
    dragSourceFade,
  } from "@/shell-common/classes";
  import { typeIconRef } from "@/shell-common/icons";
  import { localDateTime, shortWhen, typeNameOf } from "@/shell-common/strings";
  import { useTileDrag } from "./drag.svelte";
  import type { SvelteShell } from "./shell";
  import { contextMenuHandlers } from "./toolbar.svelte";
  import Icon from "./Icon.svelte";
  import SummaryBadge from "./SummaryBadge.svelte";
  import TrashDropOverlay from "./TrashDropOverlay.svelte";

  let {
    shell,
    icon,
    table = false,
  }: { shell: SvelteShell; icon: ChildIcon; table?: boolean } = $props();
  const { strings, chrome } = shell.context.config;
  const menuTriggers = contextMenuHandlers(shell, () => icon.node.id);
  const drag = useTileDrag(shell, () => icon.node.id, { axis: "y" });
  const frameState = $derived(
    cn(
      drag.dragging && dragSourceFade,
      drag.nesting && childNestRing,
      drag.trashing && cn("relative", childDangerRing),
    ),
  );
  const title = $derived(icon.openWhy ?? icon.tooltip);
  const open = (event: MouseEvent) => openChild(shell, icon, event);
</script>

{#if table}
  <tr
    draggable={drag.movable ? "true" : "false"}
    class={cn(cardPreviewTableRow, frameState)}
    {...drag.listeners}
  >
    <td class={cardPreviewTitleCell}>
      {#if drag.trashing}
        <TrashDropOverlay label={strings.dropToTrash} />
      {/if}
      <button
        type="button"
        data-chlorofil-card={icon.node.id}
        aria-label={icon.label}
        aria-disabled={icon.openWhy !== null ? "true" : undefined}
        {title}
        aria-description={icon.openWhy ?? undefined}
        class={cardPreviewRowButton}
        {...menuTriggers}
        onclick={open}
      >
        {icon.node.title}
      </button>
    </td>
    <td class={cardPreviewCell}>{typeNameOf(strings, icon.node.type)}</td>
    <td class={cardPreviewCell} title={localDateTime(icon.node.updatedAt)}>
      {shortWhen(icon.node.updatedAt) || "—"}
    </td>
  </tr>
{:else}
  <div
    draggable={drag.movable ? "true" : "false"}
    class={cn(cardPreviewRow, frameState)}
    {...drag.listeners}
  >
    {#if drag.trashing}
      <TrashDropOverlay label={strings.dropToTrash} />
    {/if}
    <button
      type="button"
      data-chlorofil-card={icon.node.id}
      aria-label={icon.label}
      aria-disabled={icon.openWhy !== null ? "true" : undefined}
      {title}
      aria-description={icon.openWhy ?? undefined}
      class={cardPreviewButton}
      {...menuTriggers}
      onclick={open}
    >
      <span class={cn(cardPreviewIcon, drag.trashing && dangerIcon)}>
        <Icon icon={typeIconRef(icon.node)} px={16} resolver={shell.iconResolver} />
      </span>
      <span class={cardPreviewTitle}>{icon.node.title}</span>
      <SummaryBadge summary={icon.summary} />
      {#if chrome.openGlyph}
        <span aria-hidden="true" data-icon-open="" title={strings.open} class={cardPreviewOpen}>
          <Icon icon={{ name: "maximize-2" }} px={12} resolver={shell.iconResolver} />
        </span>
      {/if}
    </button>
  </div>
{/if}
