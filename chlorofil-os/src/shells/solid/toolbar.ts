/**
 * Solid bindings for the card toolbar, Plus, the card menu and the editable titles; the rules are
 * shell-common's.
 */
import { type Accessor, createMemo, onCleanup } from "solid-js";
import {
  type CardCapabilities,
  type CardId,
  type CardNode,
  type CardTypeDef,
  effectiveCapabilities,
  selectReadOnly,
  selectSummary,
} from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import { cardMenuEvents } from "@/shell-common/contextMenu";
import { addEntries, templateChoices, toolbarModel } from "@/shell-common/controls";
import {
  type CardMenuModel,
  cardMenuModel,
  type CardMenuRequest,
} from "@/shell-common/menuController";
import { cardMenuEntry, type MenuEntry } from "@/shell-common/menuEntries";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { toolbarEntries } from "@/shell-common/typeEntries";
import { type MenuButtonState, useMenuButton } from "./menu";
import { accessorOf, cardTypesAccessor, toolsAccessor, watch } from "./reactive";
import { useFlash } from "./dialogs";
import type { SolidShell } from "./shell";

interface ToolbarState {
  readonly model: Accessor<ReturnType<typeof toolbarModel>>;
  readonly typed: Accessor<ReturnType<typeof toolbarEntries>["shown"]>;
}

/**
 * The toolbar of `node` at `size`, re-read on every workspace, tool list and card type registry
 * change (Plus offers a type registered later).
 */
export function useToolbar(
  shell: SolidShell,
  node: () => CardNode,
  size: "thumbnail" | "full" | "dock",
): ToolbarState {
  const { registry, store, config } = shell.context;
  const revision = toolsAccessor(registry);
  const types = cardTypesAccessor();
  const shareOpens = useControllerSelect(shell.actions, (now) => now.shareOpens);
  const state = useWorkspace(store, (now) => now);
  const model = createMemo(() => {
    revision();
    types();
    state();
    shareOpens();
    return toolbarModel(registry, config.strings, node(), size, shell.actions.shareTool());
  });
  const typed = createMemo(() => {
    revision();
    const current = node();
    const tree = state().tree;
    return toolbarEntries(
      registry,
      config.strings,
      tree,
      current,
      selectSummary(tree, current.id),
      size === "thumbnail" ? "thumbnail" : "full",
    ).shown;
  });
  return { model, typed };
}

/** Plus's menu entries on `node`; each adds through the card actions. */
function addMenuEntries(
  shell: SolidShell,
  node: CardNode,
  types: readonly CardTypeDef[],
  onAdd?: (id: CardId) => void,
): MenuEntry[] {
  const { registry, store, config } = shell.context;
  return addEntries(registry, config.strings, node, types, store.getState().tree).map((entry) => ({
    kind: "item",
    key: entry.type,
    label: entry.label,
    icon: entry.icon,
    onSelect: () => {
      shell.actions.add(node.id, entry, onAdd);
    },
  }));
}

interface AddButtonState {
  readonly button: MenuButtonState;
  /** More than one entry may arrive: Plus is a menu button. */
  readonly many: Accessor<boolean>;
  readonly entries: () => MenuEntry[];
}

/**
 * Plus on `node` (spec 05-shell §4.2): a menu button whose activation, with at most one entry the
 * card accepts now, adds it (or does nothing) without a menu; `many` follows the store.
 */
export function useAddButton(
  shell: SolidShell,
  node: () => CardNode,
  types: () => readonly CardTypeDef[],
  onAdd?: (id: CardId) => void,
): AddButtonState {
  const { registry, store } = shell.context;
  const tree = useWorkspace(store, (state) => state.tree);
  const many = createMemo(
    () => types().length + templateChoices(registry, node(), tree()).length > 1,
  );
  const entries = () => addMenuEntries(shell, node(), types(), onAdd);
  const button = useMenuButton(() => {
    const choices = entries();
    if (choices.length > 1) return false;
    const only = choices[0];
    if (only?.kind === "item") only.onSelect();
    return true;
  });
  return { button, many, entries };
}

/** Share's "copied" label for 2s after a copy, and its click. */
export function useShareButton(
  shell: SolidShell,
  id: () => CardId,
): { readonly copied: Accessor<boolean>; readonly share: () => void } {
  const { on: copied, flash } = useFlash(2000);
  return {
    copied,
    share: () =>
      void shell.actions.shareButton(id()).then((ok) => {
        if (ok) flash();
      }),
  };
}

interface CardMenuState {
  readonly model: Accessor<CardMenuModel | null>;
  readonly entries: Accessor<MenuEntry[]>;
  /** Focus after a close without a choice: the opener, else the stage heading. */
  readonly returnFocus: () => void;
}

/** The card menu of `request`, re-read on every workspace, tool list and watch change. */
export function useCardMenu(
  shell: SolidShell,
  request: () => CardMenuRequest<HTMLElement>,
): CardMenuState {
  const { context, actions, watches } = shell;
  const state = useWorkspace(context.store, (now) => now);
  const revision = toolsAccessor(context.registry);
  const watchState = accessorOf(watches.get, watches.subscribe);
  const model = createMemo(() => {
    state();
    revision();
    return cardMenuModel(
      context,
      request(),
      { watches: watchState(), shareOpens: actions.shareTool() === "ui.share.open" },
      actions,
    );
  });
  return {
    model,
    entries: createMemo(() => model()?.entries.map(cardMenuEntry) ?? []),
    returnFocus: () => {
      const { opener } = request();
      if (opener.isConnected) opener.focus();
      if (document.activeElement !== opener) focusStageHeading();
    },
  };
}

/** The card's capabilities now: its type's, less what read-only takes away. */
export function useCapabilities(
  shell: SolidShell,
  node: () => CardNode,
): Accessor<CardCapabilities> {
  const state = useWorkspace(shell.context.store, (now) => now);
  return createMemo(() => {
    const current = node();
    return effectiveCapabilities(current, selectReadOnly(state(), current.id));
  });
}

/** An editable title on screen, as `EditableText.tsx` hands it to its `ref`. */
export interface TitleRef {
  readonly startEditing: () => unknown;
}

/**
 * Binds the editable title `title` gives of card `id` as a target of `ui.card.beginRename` while it
 * is rendered.
 */
export function useTitleBinding(
  shell: SolidShell,
  id: () => CardId,
  title: () => TitleRef | null | undefined,
): void {
  let unbind: (() => void) | undefined;
  watch(
    id,
    (now) => {
      unbind?.();
      unbind = shell.actions.bindTitle(now, title);
    },
    { immediate: true },
  );
  onCleanup(() => unbind?.());
}

/** Every card-menu entry point of one element (contextMenu.ts), to spread onto it. */
export function contextMenuHandlers(shell: SolidShell, id: () => CardId) {
  const on = cardMenuEvents(shell.actions, id);
  return {
    "on:contextmenu": on.contextmenu,
    "on:keydown": on.keydown,
    "on:pointerdown": on.pointerdown,
    "on:pointermove": on.pointermove,
    "on:pointerup": on.pointerup,
    "on:pointercancel": on.pointercancel,
    "oncapture:click": on.clickCapture,
  };
}
