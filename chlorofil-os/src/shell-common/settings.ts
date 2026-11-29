/**
 * The Settings dialog's fixed rows (spec 05-shell §4.4) as every shell draws them: the rows the
 * type's `settingsRows` names, in its order (default all), minus the number under `chrome.numbers:
 * false` or `display.number: false` and the UUID under `chrome.cardIds: false` or `display.cardId:
 * false`. Framework-free.
 */
import {
  type CardNode,
  getCardType,
  liveChildren,
  selectDescendantCount,
  selectDisplayNumber,
  selectHomePath,
  SETTINGS_ROWS,
  type SettingsRow,
} from "@/core";
import { linksTo } from "./links";
import {
  fill,
  numberShown,
  type ShellConfig,
  showsCardId,
  shownNumber,
  typeLabel,
} from "./strings";

/** One fixed row: its label and value (the UUID row's value is the id; the shell adds Copy). */
export interface SettingsRowModel {
  readonly row: SettingsRow;
  readonly label: string;
  readonly value: string;
}

/** The dialog's heading for `node`. */
export function settingsTitle(node: CardNode): string {
  return `Settings: ${node.title}`;
}

/** The fixed rows of `node`'s Settings dialog, in order. */
export function settingsRows(
  config: ShellConfig,
  tree: CardNode,
  node: CardNode,
): SettingsRowModel[] {
  const { strings } = config;
  const def = getCardType(node.type);
  const number = shownNumber(config, node, selectDisplayNumber(tree, node.id));
  const hidden = new Set<SettingsRow>([
    ...(numberShown(config, node) ? [] : ["number" as const]),
    ...(showsCardId(config, node) ? [] : ["uuid" as const]),
  ]);
  const order = (def?.settingsRows ?? SETTINGS_ROWS).filter((row) => !hidden.has(row));
  const values: Readonly<Record<SettingsRow, readonly [string, string]>> = {
    uuid: [strings.settingsUuid, node.id],
    type: [
      strings.settingsType,
      def ? typeLabel(strings, def) : fill(strings.settingsUnknownType, { type: node.type }),
    ],
    number: [strings.settingsNumber, number || strings.settingsRootNumber],
    homePath: [strings.settingsHomePath, selectHomePath(tree, node.id)],
    childCount: [
      strings.settingsChildren,
      fill(strings.settingsChildCount, {
        direct: liveChildren(node).length,
        all: selectDescendantCount(tree, node.id),
      }),
    ],
    links: [strings.settingsLinks, String(linksTo(tree, node.id))],
  };
  return order.map((row) => {
    const [label, value] = values[row];
    return { row, label, value };
  });
}
