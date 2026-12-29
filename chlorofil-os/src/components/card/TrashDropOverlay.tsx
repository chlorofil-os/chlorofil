import { trashTint } from "@/shell-common/classes";

/**
 * The trash's drop highlight: a tint over the tile or stage body, and `label` for assistive tech
 * while it shows. The parent is `relative` and carries the ring.
 */
export function TrashDropOverlay({ label }: { label: string }) {
  return (
    <span role="status" className={trashTint}>
      <span className="sr-only">{label}</span>
    </span>
  );
}
