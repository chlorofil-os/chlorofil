import {
  type FullContext,
  getCardType,
  isRefusal,
  LINK_TYPE,
  type RecommendedAction,
  ROOT_ID,
} from "@/core";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "./strings";
import { NOTE_TYPE } from "./noteData";

const add = (label: string, icon: string, type: string): RecommendedAction => ({
  label,
  icon: { name: icon },
  onClick: (ctx) => {
    const added = ctx.addChild(type);
    return isRefusal(added) ? added : undefined;
  },
});

/**
 * The container's recommended actions (DS §3.9) worded by `strings`, only while it is empty: on
 * the root `addCard`, `addNote`, `importWorkspace` (the file picker, then a confirmation, spec
 * 02-card-types §1, spec 06-persistence-sync §3); elsewhere `addCard`, `addNote` and, while the
 * link type is registered, `linkExisting` (spec 04-facts-query §6), which opens the card picker for
 * a link under this card. Plain data: `onClick` runs with the view's `ctx` and returns
 * `ctx.addChild`'s refusal, which the shell shows; `tool` is a registry call the shell makes.
 */
export function wordedContainerActions(
  strings: ShellStrings,
): (ctx: FullContext) => readonly RecommendedAction[] {
  const addCard = add(strings.addCard, "plus", "container");
  const addNote = add(strings.addNote, "sticky-note", NOTE_TYPE);
  return (ctx) => {
    if (ctx.meta.childCount > 0) return [];
    if (ctx.id === ROOT_ID) {
      const importWorkspace: RecommendedAction = {
        label: strings.importWorkspace,
        icon: { name: "upload" },
        tool: { name: "workspace.import", args: {} },
      };
      return [addCard, addNote, importWorkspace];
    }
    if (!getCardType(LINK_TYPE)) return [addCard, addNote];
    const linkExisting: RecommendedAction = {
      label: strings.linkExisting,
      icon: { name: "link-2" },
      tool: { name: "ui.linkPicker.open", args: { parentId: ctx.id } },
    };
    return [addCard, addNote, linkExisting];
  };
}

/** The container's recommended actions in the default wording (the type's own). */
export const containerActions = wordedContainerActions(DEFAULT_SHELL_STRINGS);
