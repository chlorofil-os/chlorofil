import { cn } from "@/lib/cn";
import { badge, badgeTone } from "@/shell-common/classes";

interface NumberBadgeProps {
  value: string;
  tone?: "default" | "subtle";
  title?: string | undefined;
}

/** A card's display number. Never shrinks: it is short and must always read in full. */
export function NumberBadge({ value, tone = "default", title }: NumberBadgeProps) {
  return (
    <span title={title} data-card-number="" className={cn(badge, badgeTone[tone])}>
      {value}
    </span>
  );
}
