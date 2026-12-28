import { cn } from "@/lib/cn";
import { badge, badgeTone } from "@/shell-common/classes";

interface NumberBadgeProps {
  value: string;
  tone?: "default" | "subtle";
  title?: string | undefined;
}

/**
 * A card's display number (DS §1.3): sans, tabular figures; `default` the full title bar's subtle
 * chip. Never shrinks: a display number is short and must always read in full.
 */
export function NumberBadge({ value, tone = "default", title }: NumberBadgeProps) {
  return (
    <span title={title} data-card-number="" className={cn(badge, badgeTone[tone])}>
      {value}
    </span>
  );
}
