/**
 * Per-card memo maps shared by the selectors (spec 01-model §2): each keeps, across tree versions,
 * the last value a selector derived for a card, so an equal value keeps its reference (spec
 * 03-views §1 rule 3). The tree index drops the ids of removed cards from every map. Its own
 * module, with no imports, so selector modules that import each other can create their maps at
 * load.
 */
import type { CardId } from "./model";

const maps: Map<CardId, unknown>[] = [];

/** A new map from card id to the last value a selector derived for that card. */
export function lastValueMap<T>(): Map<CardId, T> {
  const map = new Map<CardId, T>();
  maps.push(map);
  return map;
}

/** Drops `ids` from every map (the cards are gone). */
export function forgetCards(ids: Iterable<CardId>): void {
  for (const id of ids) for (const map of maps) map.delete(id);
}

/** Keeps only the ids `keep` holds, in every map (a full re-index). */
export function keepCards(keep: ReadonlyMap<CardId, unknown>): void {
  for (const map of maps) for (const id of map.keys()) if (!keep.has(id)) map.delete(id);
}
