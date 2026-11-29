import { trashTint } from "@/shell-common/classes";

/**
 * The trash's drop highlight (DS §3.11): a `danger` @10% tint over the tile or stage body, and
 * `label` ("Drop to move to the trash") for assistive tech while it shows. The parent is
 * `relative` and carries the ring.
 */
export function TrashDropOverlay({ label }: { label: string }) {
  return (
    <span role="status" className={trashTint}>
      <span className="sr-only">{label}</span>
    </span>
  );
}
