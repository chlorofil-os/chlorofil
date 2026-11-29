<script lang="ts">
  /**
   * A card's summary badge (spec 05-shell §4.11), as the React shell's `SummaryBadge`: its text
   * and tone (`badgeOf`), the text also its tooltip; nothing without one.
   */
  import type { Summary } from "@/core";
  import { cn } from "@/lib/cn";
  import { summaryBadge, summaryBadgeTone } from "@/shell-common/classes";
  import { badgeOf } from "@/shell-common/typeEntries";

  let { summary }: { summary: Summary } = $props();
  const badge = $derived(badgeOf(summary));
</script>

{#if badge}
  <span
    data-summary-badge=""
    title={badge.text}
    class={cn(summaryBadge, summaryBadgeTone[badge.tone])}>{badge.text}</span
  >
{/if}
