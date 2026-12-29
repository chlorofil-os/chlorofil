<script lang="ts">
  /**
   * One card icon, in a thumbnail and as an `item` of the `icons` layout. The whole cell is the
   * Open button, a drop target, and a drag source while the card may move or copy.
   */
  import { cn } from "@/lib/cn";
  import { type ChildIcon, openChild } from "@/shell-common/childIcons";
  import {
    cardIconBox,
    cardIconButton,
    cardIconCell,
    cardIconClamp,
    cardIconText,
    childDangerRing,
    childNestRing,
    dangerIcon,
    dragSourceFade,
    focusRing,
    layoutIconSelected,
    summaryBadge,
    summaryBadgeTone,
  } from "@/shell-common/classes";
  import { ICON_VIEW_BOX } from "@/shell-common/cardViewParts";
  import { typeIconRef } from "@/shell-common/icons";
  import { useTileDrag } from "./drag.svelte";
  import type { SvelteShell } from "./shell";
  import { badgeOf } from "@/shell-common/typeEntries";
  import { contextMenuHandlers } from "./toolbar.svelte";
  import Icon from "./Icon.svelte";
  import IconViewHost from "./IconViewHost.svelte";
  import TrashDropOverlay from "./TrashDropOverlay.svelte";

  let {
    shell,
    icon,
    item = false,
    selected = false,
  }: { shell: SvelteShell; icon: ChildIcon; item?: boolean; selected?: boolean } = $props();
  const { strings, chrome } = shell.context.config;
  const menuTriggers = contextMenuHandlers(shell, () => icon.node.id);
  const badge = $derived(badgeOf(icon.summary));
  const drag = useTileDrag(shell, () => icon.node.id);
  const open = (event: MouseEvent) => openChild(shell, icon, event);
</script>

<div
  data-selected={selected ? "true" : undefined}
  draggable={drag.movable ? "true" : "false"}
  class={cn(
    cardIconCell,
    focusRing,
    item && layoutIconSelected,
    drag.dragging && dragSourceFade,
    drag.nesting && childNestRing,
    drag.trashing && cn("relative", childDangerRing),
  )}
  {...drag.listeners}
>
  {#if drag.trashing}
    <TrashDropOverlay label={strings.dropToTrash} />
  {/if}
  <button
    type="button"
    data-chlorofil-card={icon.node.id}
    data-layout-item={item ? icon.node.id : undefined}
    aria-label={icon.label}
    aria-disabled={icon.openWhy !== null ? "true" : undefined}
    title={icon.openWhy ?? undefined}
    aria-description={icon.openWhy ?? undefined}
    class={cardIconButton}
    {...menuTriggers}
    onclick={open}
  >
    <IconViewHost {shell} node={icon.node} boxClass={ICON_VIEW_BOX}>
      <span data-chlorofil-card={icon.node.id} data-size="icon" class={ICON_VIEW_BOX}>
        <span data-icon-box="" class={cn(cardIconBox, drag.trashing && dangerIcon)}>
          <Icon icon={typeIconRef(icon.node)} px={20} resolver={shell.iconResolver} />
        </span>
        <span class={cardIconText} title={icon.tooltip}>
          <span class={cardIconClamp}>{icon.node.title}</span>
        </span>
      </span>
    </IconViewHost>
    {#if chrome.openGlyph}
      <span
        aria-hidden="true"
        data-icon-open=""
        title={icon.openWhy ? `${strings.open}: ${icon.openWhy}` : strings.open}
        class="absolute right-0 top-0 rounded-sm p-0.5 text-muted-foreground transition-colors group-hover:text-accent-foreground"
      >
        <Icon icon={{ name: "maximize-2" }} px={12} resolver={shell.iconResolver} />
      </span>
    {/if}
    {#if badge}
      <span
        data-summary-badge=""
        title={badge.text}
        class={cn(summaryBadge, summaryBadgeTone[badge.tone], "absolute left-0 top-0")}
        >{badge.text}</span
      >
    {/if}
  </button>
</div>
