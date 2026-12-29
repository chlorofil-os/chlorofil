/**
 * The synthetic root of partial access (spec 06-persistence-sync §9.1), pure. A caller who cannot
 * read the root gets no root record; the client shows a read-only root holding the topmost readable
 * cards. Nothing of it is sent: the records of a tree shown that way go back to their real places
 * before the diff.
 */
import {
  type CardCapabilities,
  type CardId,
  CAPABILITY_KEYS,
  createdStamps,
  ROOT_ID,
  UNSTAMPED,
} from "../model";
import { sameRecord, type WireCard } from "./diff";

/** Every capability off: what is put under it is never sent. */
const LOCKED: Partial<CardCapabilities> = Object.fromEntries(
  CAPABILITY_KEYS.map((key) => [key, false]),
);

/**
 * `records` as shown: without a root record, a synthetic one titled `title` holds every card whose
 * parent is not among them (also when there is none).
 */
export function withSyntheticRoot(
  records: ReadonlyMap<CardId, WireCard>,
  title: string,
): ReadonlyMap<CardId, WireCard> {
  if (records.has(ROOT_ID)) return records;
  const root: WireCard = {
    id: ROOT_ID,
    parentId: null,
    orderKey: "V",
    type: "container",
    title,
    autoTitle: false,
    data: {},
    capabilities: LOCKED,
    ...createdStamps(UNSTAMPED),
  };
  const shown = new Map<CardId, WireCard>([[ROOT_ID, root]]);
  for (const [id, record] of records) {
    const topmost = record.parentId === null || !records.has(record.parentId);
    shown.set(id, topmost ? { ...record, parentId: ROOT_ID } : record);
  }
  return shown;
}

/**
 * The records of a tree shown with a synthetic root in their real places: a card under the root
 * takes its parent and key from `real`; one not in `real` (added under the read-only root) goes
 * with every card inside it.
 */
export function withoutSyntheticRoot(
  records: ReadonlyMap<CardId, WireCard>,
  real: ReadonlyMap<CardId, WireCard>,
): Map<CardId, WireCard> {
  const out = new Map<CardId, WireCard>();
  const gone = new Set<CardId>();
  for (const [id, record] of records) {
    if (id === ROOT_ID) continue;
    if (record.parentId === ROOT_ID) {
      const known = real.get(id);
      if (!known) {
        gone.add(id);
        continue;
      }
      const placed = { ...record, parentId: known.parentId, orderKey: known.orderKey };
      out.set(id, sameRecord(known, placed) ? known : placed);
    } else if (record.parentId !== null && gone.has(record.parentId)) gone.add(id);
    else out.set(id, record);
  }
  return out;
}
