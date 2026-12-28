import {
  type CardNode,
  cardTypeStatus,
  type CardView,
  type FullContext,
  getCardType,
  type Lazy,
} from "@/core";
import type { ShellStrings } from "./strings";
import { wordedViewsOf } from "./wordedViews";

/**
 * The type's Settings view of `node` (spec 05-shell §4.4), its worded one if any; undefined without
 * one, for an unknown type and for invalid data.
 */
export function settingsViewOf(
  node: CardNode,
  strings: ShellStrings,
): Lazy<CardView<FullContext>> | undefined {
  const def = cardTypeStatus(node) === "ok" ? getCardType(node.type) : undefined;
  return def && (wordedViewsOf(def)?.(strings).settings ?? def.views.settings);
}
