/**
 * The built-in `dock` type (spec 02-card-types §4, decision 246): one system card per dock slot,
 * created and pruned by core (`core/dock.ts`), whose children are the links to the docked cards.
 * Its full view is the container's, in its fixed `tabs` layout (spec 03-views §3.1); no settings
 * view, so the layout cannot change. Never offered by Plus; not moved out or copied; takes no
 * cards by create, move or copy (`canAddChildren: false`) and lets none out by a move
 * (`canMoveChildrenOut: false`; its tabs reorder in place): only the dock tools add or drop links.
 */
import { type CardTypeDef, DOCK_TYPE, LINK_TYPE } from "@/core";
import type { ContainerData } from "@/shell-common/containerData";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import type { WordedViews } from "@/shell-common/wordedViews";
import { containerViews } from "./types";

/** The container's thumbnail and full view worded by `strings`, without its settings view. */
export const dockViews: WordedViews<ContainerData> = (strings) => {
  const { thumbnail, full } = containerViews(strings);
  return { thumbnail, full };
};

export const dockType: CardTypeDef<ContainerData> = {
  type: DOCK_TYPE,
  label: "Dock",
  icon: { name: "panel-right" },
  defaultData: () => ({ layout: "tabs" }),
  isValid: (data: unknown): data is ContainerData =>
    typeof data === "object" && data !== null && !Array.isArray(data),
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
