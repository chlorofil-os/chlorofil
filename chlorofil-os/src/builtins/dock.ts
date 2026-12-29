/**
 * The built-in `dock` type (spec 02-card-types §4): one system card per dock slot, created and
 * pruned by core (core/dock.ts), whose children are the links to the docked cards. No settings
 * view, so its `tabs` layout cannot change. It takes no cards and lets none out by a move: only the
 * dock tools add or drop links.
 */
import { type CardTypeDef, DOCK_TYPE, isPlainObject, LINK_TYPE } from "@/core";
import type { ContainerData } from "@/shell-common/containerData";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import type { WordedViews } from "@/shell-common/wordedViews";
import { containerViews } from "./types";

/** The container's views, without its settings view. */
export const dockViews: WordedViews<ContainerData> = (strings) => {
  const { thumbnail, full } = containerViews(strings);
  return { thumbnail, full };
};

export const dockType: CardTypeDef<ContainerData> = {
  type: DOCK_TYPE,
  label: "Dock",
  icon: { name: "panel-right" },
  defaultData: () => ({ layout: "tabs" }),
  isValid: (data: unknown): data is ContainerData => isPlainObject(data),
  acceptsChildren: [LINK_TYPE],
  defaultCapabilities: {
    canMoveOut: false,
    canMoveChildrenOut: false,
    canCopy: false,
    canAddChildren: false,
  },
  summarize: (_data, children) => ({
    text: children.length === 1 ? "1 tab" : `${children.length} tabs`,
  }),
  views: dockViews(DEFAULT_SHELL_STRINGS),
};
