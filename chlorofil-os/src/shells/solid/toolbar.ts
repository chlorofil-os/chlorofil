/**
 * The Solid shell's card toolbar and card menu entry points (spec 05-shell §3.1, §4.1, §4.2), for
 * `CardToolbar.tsx`, `AddButton.tsx`, `CardMenuButton.tsx`, `CardMenu.tsx` and the tiles and
 * title bar: the toolbar's model (shell-common/controls.ts `toolbarModel`, the type's toolbar
 * entries), Plus's entries, the card's capabilities, a title bound for `ui.card.beginRename`, and
 * the context-menu triggers of a tile or bar (right-click, Shift+F10 / ContextMenu, long-press),
 * as the Vue shell's. The rules are shell-common's and the card actions' controller's.
 */
import { type Accessor, createMemo, createSignal, onCleanup } from "solid-js";
import {
  type CardCapabilities,
  type CardId,
  type CardNode,
  type CardTypeDef,
  effectiveCapabilities,
  selectReadOnly,
  selectSummary,
} from "@/core";
import { EMPTY_WATCHES } from "@/core/notifications";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import { isContextMenuKey, keepsNativeContextMenu } from "@/lib/dom";
import { addEntries, templateChoices, toolbarModel } from "@/shell-common/controls";
import {
  type CardMenuModel,
  cardMenuModel,
  type CardMenuRequest,
  createLongPress,
  type PressPoint,
} from "@/shell-common/menuController";
import { cardMenuEntry, type MenuEntry } from "@/shell-common/menuEntries";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { toolbarEntries } from "@/shell-common/typeEntries";
import { type MenuButtonState, useMenuButton } from "./menu";
import { accessorOf, cardTypesAccessor, toolsAccessor, watch } from "./reactive";
import type { SolidShell } from "./shell";

/**
 * The id of the one card menu (spec 05-shell §3): `aria-controls` of every `⋮` while it is open.
 */
export const CARD_MENU_ID = "chlorofil-card-menu";

/** What a card's toolbar shows. */
export interface ToolbarState {
  readonly model: Accessor<ReturnType<typeof toolbarModel>>;
  readonly typed: Accessor<ReturnType<typeof toolbarEntries>["shown"]>;
}

/**
 * The toolbar of `node` at `size` (spec 05-shell §4.1): Add, the type's toolbar entries, Share,
 * the last button (Open on a tile, Zoom out on the stage, none in the dock, §1.4), each shown,
 * disabled with its reason or left out by shell-common's rules; re-read on every workspace, tool
 * list and card type registry change (Plus offers a type registered later).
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

/**
 * Plus's menu entries on `node` (spec 05-shell §4.2): the types `workspace.card.create` accepts
 * now, then "New from template ▸ <title>"; each adds through the card actions.
 */
export function addMenuEntries(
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

/** What Plus gives its component. */
export interface AddButtonState {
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

/** Share's label for 2s after a copy (spec 06-persistence-sync §9.3), and its click. */
export function useShareButton(
  shell: SolidShell,
  id: () => CardId,
): { readonly copied: Accessor<boolean>; readonly share: () => void } {
  const [copied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    clearTimeout(timer);
  });
  return {
    copied,
    share: () =>
      void shell.actions.shareButton(id()).then((ok) => {
        if (!ok) return;
        setCopied(true);
        clearTimeout(timer);
        timer = setTimeout(() => {
          setCopied(false);
        }, 2000);
      }),
  };
}

/** What the open card menu draws. */
export interface CardMenuState {
  readonly model: Accessor<CardMenuModel | null>;
  readonly entries: Accessor<MenuEntry[]>;
  /** Focus after a close without a choice: the opener, else the stage heading. */
  readonly returnFocus: () => void;
}

/**
 * The card menu of `request` (spec 05-shell §3.1, §4.10): the shared model (`cardMenuModel`: the
 * card's items, or the bulk menu of a selection it heads), re-read on every workspace, tool list
 * and watch change.
 */
export function useCardMenu(
  shell: SolidShell,
  request: () => CardMenuRequest<HTMLElement>,
): CardMenuState {
  const { context, actions, watches } = shell;
  const state = useWorkspace(context.store, (now) => now);
  const revision = toolsAccessor(context.registry);
  const watchState = watches
    ? accessorOf(
        () => watches.get(),
        (changed) => watches.subscribe(changed),
      )
    : () => EMPTY_WATCHES;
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

/**
 * The card's capabilities now (spec 02-card-types §2.1): its type's, less what read-only takes
 * away.
 */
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
 * Binds the editable title `title` gives of card `id` as a target of `ui.card.beginRename` (spec
 * 05-shell §4.3) while it is rendered.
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

/** The native event handlers of one element's card-menu entry points, spread onto it. */
export interface ContextMenuHandlers {
  readonly "on:contextmenu": (event: MouseEvent) => void;
  readonly "on:keydown": (event: KeyboardEvent) => void;
  readonly "on:pointerdown": (event: PointerEvent) => void;
  readonly "on:pointermove": (event: PointerEvent) => void;
  readonly "on:pointerup": () => void;
  readonly "on:pointercancel": () => void;
  readonly "oncapture:click": (event: MouseEvent) => void;
}

/**
 * Every card-menu entry point of one element (spec 05-shell §3): right-click (at the pointer),
 * Shift+F10 or the ContextMenu key while it or a descendant has focus, and long-press (the click
 * after it is swallowed, its native `contextmenu` ignored). Text fields and the breadcrumb keep
 * the browser's menu. The element is the opener, where focus returns.
 */
export function contextMenuHandlers(shell: SolidShell, id: () => CardId): ContextMenuHandlers {
  let element: HTMLElement | null = null;
  const open = (opener: HTMLElement, at?: PressPoint) => {
    shell.actions.openMenu({ cardId: id(), opener, trigger: "context", ...(at ? { at } : {}) });
  };
  const press = createLongPress({
    onLongPress: (at) => {
      if (element) open(element, at);
    },
  });
  return {
    "on:contextmenu": (event) => {
      if (press.contextMenu()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (keepsNativeContextMenu(event.target)) return;
      if (!(event.currentTarget instanceof HTMLElement)) return;
      event.preventDefault();
      event.stopPropagation();
      open(
        event.currentTarget,
        event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined,
      );
    },
    "on:keydown": (event) => {
      if (!isContextMenuKey(event) || keepsNativeContextMenu(event.target)) return;
      if (!(event.currentTarget instanceof HTMLElement)) return;
      event.preventDefault();
      event.stopPropagation();
      open(event.currentTarget);
    },
    "on:pointerdown": (event) => {
      if (event.currentTarget instanceof HTMLElement) element = event.currentTarget;
      press.down(
        {
          pointerId: event.pointerId,
          pointerType: event.pointerType,
          x: event.clientX,
          y: event.clientY,
        },
        event,
      );
    },
    "on:pointermove": (event) => {
      press.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY });
    },
    "on:pointerup": press.end,
    "on:pointercancel": press.end,
    "oncapture:click": (event) => {
      if (!press.click()) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
