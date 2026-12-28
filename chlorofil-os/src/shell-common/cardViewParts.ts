/** What a shell's card view host draws around a view (spec 03-views §1). */
import type { PickOptions, PickValue } from "@/core";
import type { MenuEntry } from "./menuEntries";
import { fill, type ShellStrings } from "./strings";
import type { HostSize, ViewSource } from "./viewMount";
import { pickKey } from "./viewPrompts";

/** The classes of a view's container. */
export const VIEW_BOX = "flex min-h-0 flex-1 flex-col";

/** The classes of an icon view's container, and of the shell's default icon. */
export const ICON_VIEW_BOX = "flex w-full flex-col items-center gap-1.5";

/** What shows in place of a card's view. */
interface ViewNotice {
  /** A lucide icon name. */
  readonly icon: string;
  readonly title: string;
  readonly body: string;
  readonly tone: string;
}

/**
 * The notice of an unknown type, or of invalid data in a thumbnail; null when the card has a view.
 * At full size `invalidDataView` shows invalid data.
 */
export function viewNotice(
  source: ViewSource<HostSize>,
  type: string,
  size: HostSize,
  strings: ShellStrings,
): ViewNotice | null {
  if (source.kind === "unknown") {
    return {
      icon: "file-question",
      title: fill(strings.unknownTypeTitle, { type }),
      body: size === "full" ? fill(strings.unknownTypeBody, { type }) : "",
      tone: "text-muted-foreground",
    };
  }
  if (source.kind === "invalid" && size !== "full") {
    return {
      icon: "file-warning",
      title: strings.invalidDataTitle,
      body: "",
      tone: "text-destructive",
    };
  }
  return null;
}

/** An open `ctx.pick` (spec 03-views §1.7). */
interface PickAsk {
  readonly options: PickOptions;
  readonly answer: (value: PickValue | null) => void;
}

/** The menu entries of an open pick; none while nothing is asked. */
export function pickEntries(ask: PickAsk | null): readonly MenuEntry[] {
  if (!ask) return [];
  return ask.options.items.map((item, i) => ({
    kind: "item",
    key: pickKey(i),
    label: item.label,
    role: "menuitemradio",
    checked: item.value === ask.options.selected,
    ...(item.description ? { description: item.description } : {}),
    ...(item.disabled ? { disabled: true } : {}),
    onSelect: () => ask.answer(item.value),
  }));
}
