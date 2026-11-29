import type { Summary } from "@/core";
import { summaryBadge, summaryBadgeTone } from "@/shell-common/classes";
import { badgeOf } from "@/shell-common/typeEntries";
import { cn } from "@/lib/cn";

/**
 * A summary `badge` (spec 05-shell §4.11, decision 161): icon-size, tinted by its tone; its text is
 * also its `title`. Nothing without one.
 */
export function SummaryBadge({ summary, className }: { summary: Summary; className?: string }) {
  const badge = badgeOf(summary);
  if (!badge) return null;
  return (
    <span
      data-summary-badge=""
      title={badge.text}
      className={cn(summaryBadge, summaryBadgeTone[badge.tone], className)}
    >
      {badge.text}
    </span>
  );
}
