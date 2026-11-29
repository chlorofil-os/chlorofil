import { type CardId, selectSummary, type WorkspaceState } from "@/core";
import { useWorkspace } from "@/bindings/react";
import { type IconComponent, NumberBadge, SummaryBadge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { tileNumber } from "@/shell-common/classes";

/**
 * A card's type icon, number and summary badge (spec 05-shell §4.11), leading its thumbnail bar and
 * its full title bar: the outline number, or on a tile the subtle one (`tileNumber`, decision 181).
 */
export function CardLeading({
  Icon,
  number,
  numberId,
  uid,
  cardId,
  fixed = false,
  subtle = false,
  danger = false,
}: {
  /** The card whose summary `badge` shows after the number; none without. */
  cardId?: CardId;
  Icon: IconComponent;
  number: string;
  /** The number's id, for the tile's `aria-labelledby`. */
  numberId?: string;
  /** Shown as the number's tooltip only; never in an accessible name. */
  uid?: string | undefined;
  /**
   * Never shrinks, so the number badge is never clipped (the full title bar and the tile's bar).
   */
  fixed?: boolean;
  /** The tile's subtle, tabular number instead of the outline badge. */
  subtle?: boolean;
  /** The icon in the `danger` tone (the trash's drop highlight, DS §3.11). */
  danger?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2",
        fixed ? "shrink-0" : "min-w-0 shrink overflow-hidden",
      )}
    >
      <Icon
        size={20}
        className={cn("shrink-0", danger ? "text-destructive" : "text-muted-foreground")}
      />
      {!number ? null : subtle ? (
        <span id={numberId} title={uid} data-card-number="" className={tileNumber}>
          {number}
        </span>
      ) : (
        <NumberBadge {...(numberId ? { id: numberId } : {})} value={number} title={uid} />
      )}
      {cardId === undefined ? null : <LeadingBadge cardId={cardId} />}
    </div>
  );
}

function LeadingBadge({ cardId }: { cardId: CardId }) {
  const summary = useWorkspace((state: WorkspaceState) => selectSummary(state.tree, cardId));
  return <SummaryBadge summary={summary} />;
}
