/**
 * A native shell's quick switcher rows (spec 05-shell §2.7, §7; decision 240), for the Vue and
 * Svelte shells' `QuickSwitcher` and `SwitcherOption`: the controller's groups with each option's
 * index in the one list it counts, and what an option row shows (its accessible name, its title
 * and snippet split around the match, the parent path, "Current", the summary badge, a command's
 * target). The state and the rules are the switcher controller's.
 */
import { type CardNode, type IconRef, selectSummary } from "@/core";
import { typeIconRef } from "./icons";
import { commandName, type Group, type Highlight, type Option } from "./switcher";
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

/** `groups` with each option's index in `options`, in order. */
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

/** `text` split around `match`. */
export function marked(text: string, match: Highlight | undefined): Marked {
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
      /** "<title>, in <parent path>[: <snippet>][, current]". */
      readonly label: string;
      readonly title: Marked;
      readonly snippet: Marked | null;
      readonly location: string;
      readonly current: boolean;
      readonly icon: IconRef;
      readonly badge: ReturnType<typeof badgeOf>;
    };

/**
 * A row of the switcher (spec 05-shell §2.7): a card is named "<title>, in <parent path>" (root has
 * no location), never with a display number, a content match adds its snippet; a command is named
 * "<title> · <target>".
 */
export function optionView(option: Option, tree: CardNode): OptionView {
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
  const name = location ? `${node.title}, in ${location}` : node.title;
  const label = snippet === undefined ? name : `${name}: ${snippet}`;
  return {
    kind: "card",
    label: current ? `${label}, current` : label,
    title: snippet === undefined ? marked(node.title, match) : [node.title, "", ""],
    snippet: snippet === undefined ? null : marked(snippet, match),
    location,
    current,
    icon: typeIconRef(node),
    badge: badgeOf(selectSummary(tree, node.id)),
  };
}
