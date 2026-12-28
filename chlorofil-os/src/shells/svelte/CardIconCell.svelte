<script lang="ts">
  /**
   * One card icon (spec 02-card-types §1, 05-shell §6.1), as the React shell's `CardIcon`: in a
   * thumbnail's child icons and as an item of the `icons` layout (spec 03-views §3.1, decision
   * 209). The whole cell is the one Open button, named "Open <number> <title> <badge>"; Open zooms
   * in from the cell (the stage controller); a refused Open is `aria-disabled` with its reason.
   * Inside it the type's own icon view (`IconViewHost`) or the shell's default icon is the view
   * container (`data-size="icon"`); the corner open glyph only with `chrome.openGlyph` (decision
   * 208). Right-click, Shift+F10 or the ContextMenu key and long-press open its card menu, the
   * button the opener. As a layout item (`item`) the button is `data-layout-item` and the cell
   * `data-selected` while its card is in the multi-selection (decision 201). The cell is a drop
   * target and, while the card may move or copy, a drag source (spec 03-views §4,
   * drag.svelte.ts `useTileDrag`): faded while dragged, ringed while a drop would nest into it,
   * the trash highlight while a drop would move the card to it, the trash. The docked card's cell
   * is a drop target only.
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
