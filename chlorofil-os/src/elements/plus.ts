/** Plus (spec 05-shell §4.2) of a card's toolbar and of a tabs strip in the Web Components shell. */
import {
  type CardId,
  type CardNode,
  type CommandRegistry,
  selectNode,
  type WorkspaceStore,
} from "@/core";
import { createdId } from "@/shell-common/announce";
import {
  addChoices,
  type AddEntry,
  addEntries,
  templateChoices,
  type toolbarModel,
} from "@/shell-common/controls";
import { iconButton, type IconButtonHandle, type IconResolver, setAttrs } from "@/shell-common/dom";
import { addFromFile } from "@/shell-common/files";
import type { ShellStrings } from "@/shell-common/strings";
import type { CardActions } from "./actions";
import { openListMenu, openOnArrows } from "./menu";

/** What Plus works with; `actions` is the shell's, none for a card on its own. */
interface PlusSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
  readonly actions: CardActions | undefined;
}

export interface PlusHandle extends IconButtonHandle {
  /** Follows the toolbar model of `node`: the label, the reason, and a menu for several entries. */
  readonly draw: (
    add: ReturnType<typeof toolbarModel>["add"],
    node: CardNode,
    tree: CardNode,
  ) => void;
}

/**
 * Plus of card `parentId`: with one entry it adds that, with more it is a menu of them. `onAdded`
 * runs with the id of the card it added.
 */
export function plusButton(
  { store, registry, strings, actions }: PlusSources,
  resolver: IconResolver | undefined,
  parentId: CardId,
  size: "xs" | "sm",
  onAdded?: (id: CardId) => void,
): PlusHandle {
  const run = (entry: AddEntry) => {
    if (actions) {
      actions.add(parentId, entry, onAdded);
      return;
    }
    if (entry.upload) {
      addFromFile(registry, strings, parentId, entry.type, onAdded);
      return;
    }
    const { type, templateId } = entry;
    const called =
      templateId !== undefined
        ? registry.callTool("workspace.template.use", { templateId, parentId }, "ui")
        : entry.picker
          ? registry.callTool("ui.linkPicker.open", { parentId }, "ui")
          : registry.callTool("workspace.card.create", { parentId, type }, "ui");
    void called.then((result) => {
      const id = result.isError ? undefined : createdId(result.structuredContent);
      if (id !== undefined) onAdded?.(id);
    });
  };
  const open = (focusLast: boolean) => {
    const { tree } = store.getState();
    const node = selectNode(tree, parentId);
    if (!node) return;
    const entries = addEntries(registry, strings, node, addChoices(registry, node).types, tree);
    if (entries.length > 1) {
      const label = button.element.getAttribute("aria-label") ?? strings.addCard;
      const items = entries.map((entry) => ({ ...entry, onSelect: () => run(entry) }));
      openListMenu(button.element, label, items, resolver, { focusLast });
    } else if (entries[0]) run(entries[0]);
  };
  const button = iconButton(
    {
      icon: "plus",
      label: strings.addCard,
      size,
      attrs: { "aria-haspopup": "menu", "aria-expanded": "false" },
      onClick: () => open(false),
    },
    resolver,
  );
  openOnArrows(button.element, open);
  return {
    ...button,
    draw: (add, node, tree) => {
      button.setLabel(add.label);
      button.setReason(add.reason);
      const many = add.shown && add.types.length + templateChoices(registry, node, tree).length > 1;
      if (many === button.element.hasAttribute("aria-haspopup")) return;
      setAttrs(button.element, {
        "aria-haspopup": many ? "menu" : null,
        "aria-expanded": many ? "false" : null,
      });
    },
  };
}
