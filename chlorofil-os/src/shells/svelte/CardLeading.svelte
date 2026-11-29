<script lang="ts">
  /**
   * A card's type icon, number and summary badge (spec 05-shell §4.11), leading its thumbnail bar
   * and its full title bar: the outline number, or on a tile the subtle one (`tileNumber`,
   * decision 181). With `danger` the icon is in the `danger` tone (the trash's drop highlight, DS
   * §3.11). The badge follows the store and the card types registered (tiles.svelte.ts
   * `useSummary`).
   */
  import type { CardNode } from "@/core";
  import { cn } from "@/lib/cn";
  import {
    badge,
    badgeTone,
    summaryBadge,
    summaryBadgeTone,
    tileNumber,
  } from "@/shell-common/classes";
  import { typeIconRef } from "@/shell-common/icons";
  import { badgeOf } from "@/shell-common/typeEntries";
  import type { SvelteShell } from "./shell";
  import { useSummary } from "./tiles.svelte";
  import Icon from "./Icon.svelte";

  let {
    shell,
    node,
    number,
    numberId,
    uid,
    subtle = false,
    danger = false,
  }: {
    shell: SvelteShell;
    node: CardNode;
    number: string;
    numberId?: string | undefined;
    uid?: string | undefined;
    subtle?: boolean;
    danger?: boolean;
  } = $props();
  const summary = useSummary(shell, () => node.id);
  const shownBadge = $derived(badgeOf(summary.current));
  const iconRef = $derived(typeIconRef(node));
</script>

<div class="flex shrink-0 items-center gap-2">
  <Icon
    icon={iconRef}
    px={20}
    iconClass={cn("shrink-0", danger ? "text-destructive" : "text-muted-foreground")}
    resolver={shell.iconResolver}
  />
  {#if number}
    {#if subtle}
      <span id={numberId} title={uid} data-card-number="" class={tileNumber}>{number}</span>
    {:else}
      <span id={numberId} title={uid} data-card-number="" class={cn(badge, badgeTone.default)}
        >{number}</span
      >
    {/if}
  {/if}
  {#if shownBadge}
    <span
      data-summary-badge=""
      title={shownBadge.text}
      class={cn(summaryBadge, summaryBadgeTone[shownBadge.tone])}>{shownBadge.text}</span
    >
  {/if}
</div>
