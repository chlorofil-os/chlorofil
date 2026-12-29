/** The quick switcher's rows as the native shells draw them (spec 05-shell §2.7). */
import { type CardNode, type IconRef, selectSummary } from "@/core";
import { typeIconRef } from "./icons";
import type { ShellStrings } from "./strings";
import { cardOptionName, commandName, type Group, type Highlight, type Option } from "./switcher";
import { badgeOf } from "./typeEntries";

/** The listbox's id, the combobox's `aria-controls`. */
export const SWITCHER_LIST_ID = "chlorofil-switcher-list";

/** The element id of the option at `index`, the combobox's `aria-activedescendant`. */
export const switcherOptionId = (index: number): string =>
  `chlorofil-switcher-option-${String(index)}`;

/** A group with its options' indices in the controller's one list. */
export interface NumberedGroup {
  readonly label: string;
  readonly options: readonly { readonly option: Option; readonly index: number }[];
}

export function numberedGroups(groups: readonly Group[]): NumberedGroup[] {
  let index = -1;
  return groups.map((group) => ({
    label: group.label,
    options: group.options.map((option) => {
      index += 1;
      return { option, index };
    }),
  }));
}

/** A text split around its match: before, the match (drawn `font-semibold`), after. */
export type Marked = readonly [string, string, string];

function marked(text: string, match: Highlight | undefined): Marked {
  if (!match) return [text, "", ""];
  const end = match.start + match.length;
  return [text.slice(0, match.start), text.slice(match.start, end), text.slice(end)];
}

/** What a card or command row shows. */
export type OptionView =
  | {
      readonly kind: "command";
      readonly label: string;
      readonly title: Marked;
      readonly target: string | undefined;
    }
  | {
      readonly kind: "card";
      readonly label: string;
      readonly title: Marked;
      readonly snippet: Marked | null;
      readonly location: string;
      readonly current: boolean;
      readonly icon: IconRef;
      readonly badge: ReturnType<typeof badgeOf>;
    };

/** A row of the switcher. A card's accessible name never has a display number. */
export function optionView(option: Option, tree: CardNode, strings: ShellStrings): OptionView {
  if (option.kind === "command") {
    const { command } = option;
    return {
      kind: "command",
      label: commandName(command),
      title: marked(command.title, command.match),
      target: command.target,
    };
  }
  const { node, location, current, match, snippet } = option;
  return {
    kind: "card",
    label: cardOptionName(option, strings),
    title: snippet === undefined ? marked(node.title, match) : [node.title, "", ""],
    snippet: snippet === undefined ? null : marked(snippet, match),
    location,
    current,
    icon: typeIconRef(node),
    badge: badgeOf(selectSummary(tree, node.id)),
  };
}
