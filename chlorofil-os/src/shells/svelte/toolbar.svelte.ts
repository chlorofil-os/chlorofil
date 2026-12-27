/**
 * The Svelte shell's card toolbar and card menu entry points (spec 05-shell §3.1, §4.1, §4.2), for
 * `CardToolbar.svelte`, `AddButton.svelte`, `CardMenuButton.svelte`, `CardMenu.svelte` and the
 * tiles and title bar: the toolbar's model (shell-common/controls.ts `toolbarModel`, the type's
 * toolbar entries), Plus's entries, the card's capabilities, a title bound for
 * `ui.card.beginRename`, and the context-menu triggers of a tile or bar (right-click, Shift+F10 /
 * ContextMenu, long-press). Controls re-read their tools when tools come or go. The rules are
 * shell-common's and the card actions' controller's.
 */
import { onDestroy } from "svelte";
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
import { controllerState } from "@/bindings/svelte";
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
import { type MenuButtonState, useMenuButton } from "./menu.svelte";
import {
  cardTypesCurrent,
  type Current,
  currentOf,
  toolsCurrent,
  watch,
  workspaceCurrent,
} from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/**
 * The id of the one card menu (spec 05-shell §3): `aria-controls` of every `⋮` while it is open.
 */
export const CARD_MENU_ID = "chlorofil-card-menu";

/** What a card's toolbar shows. */
export interface ToolbarState {
  readonly model: ReturnType<typeof toolbarModel>;
  readonly typed: ReturnType<typeof toolbarEntries>["shown"];
}

/**
 * The toolbar of `node` at `size` (spec 05-shell §4.1): Add, the type's toolbar entries, Share,
 * the last button (Open on a tile, Zoom out on the stage, none in the dock, §1.4), each shown,
 * disabled with its reason or left out by shell-common's rules; re-read on every workspace, tool
 * list and card type registry change (Plus offers a type registered later).
 */
export function useToolbar(
  shell: SvelteShell,
  node: () => CardNode,
  size: "thumbnail" | "full" | "dock",
): ToolbarState {
  const { registry, store, config } = shell.context;
  const revision = toolsCurrent(registry);
  const types = cardTypesCurrent();
  const shareOpens = controllerState(shell.actions, (now) => now.shareOpens);
  const state = workspaceCurrent(store, (now) => now);
  const model = $derived.by(() => {
    void revision.current;
    void types.current;
    void state.current;
    void shareOpens.current;
    return toolbarModel(registry, config.strings, node(), size, shell.actions.shareTool());
  });
  const typed = $derived.by(() => {
    void revision.current;
    const current = node();
    const tree = state.current.tree;
    return toolbarEntries(
      registry,
      config.strings,
      tree,
      current,
      selectSummary(tree, current.id),
      size === "thumbnail" ? "thumbnail" : "full",
    ).shown;
  });
  return {
    get model() {
      return model;
    },
    get typed() {
      return typed;
    },
  };
}

/**
 * Plus's menu entries on `node` (spec 05-shell §4.2): the types `workspace.card.create` accepts
 * now, then "New from template ▸ <title>"; each adds through the card actions.
 */
export function addMenuEntries(
  shell: SvelteShell,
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

/** What Plus gives its template. */
export interface AddButtonState {
  readonly button: MenuButtonState;
  /** More than one entry may arrive: Plus is a menu button. */
  readonly many: boolean;
  readonly entries: () => MenuEntry[];
}

/**
 * Plus on `node` (spec 05-shell §4.2): a menu button whose activation, with at most one entry the
 * card accepts now, adds it (or does nothing) without a menu; `many` follows the store.
 */
export function useAddButton(
  shell: SvelteShell,
  node: () => CardNode,
  types: () => readonly CardTypeDef[],
  onAdd?: (id: CardId) => void,
): AddButtonState {
  const { registry, store } = shell.context;
  const tree = workspaceCurrent(store, (state) => state.tree);
  const many = $derived(
    types().length + templateChoices(registry, node(), tree.current).length > 1,
  );
  const entries = () => addMenuEntries(shell, node(), types(), onAdd);
  const button = useMenuButton(() => {
    const choices = entries();
    if (choices.length > 1) return false;
    const only = choices[0];
    if (only?.kind === "item") only.onSelect();
    return true;
  });
  return {
    button,
    get many() {
      return many;
    },
    entries,
  };
}

/** Share's "copied" label for 2s after a copy, and its click. */
export interface ShareButtonState {
  readonly copied: boolean;
  readonly share: () => void;
}

/** Share's label for 2s after a copy (spec 06-persistence-sync §9.3), and its click. */
export function useShareButton(shell: SvelteShell, id: () => CardId): ShareButtonState {
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));
  return {
    get copied() {
      return copied;
    },
    share: () =>
      void shell.actions.shareButton(id()).then((ok) => {
        if (!ok) return;
        copied = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          copied = false;
        }, 2000);
      }),
  };
}

/** What the open card menu draws. */
export interface CardMenuState {
  readonly model: CardMenuModel | null;
  readonly entries: MenuEntry[];
  /** Focus after a close without a choice: the opener, else the stage heading. */
  readonly returnFocus: () => void;
}

/**
 * The card menu of `request` (spec 05-shell §3.1, §4.10): the shared model (`cardMenuModel`: the
 * card's items, or the bulk menu of a selection it heads), re-read on every workspace, tool list
 * and watch change.
 */
export function useCardMenu(
  shell: SvelteShell,
  request: () => CardMenuRequest<HTMLElement>,
): CardMenuState {
  const { context, actions, watches } = shell;
  const state = workspaceCurrent(context.store, (now) => now);
  const revision = toolsCurrent(context.registry);
  const watchState = watches
    ? currentOf(watches.get, (changed) => watches.subscribe(() => changed()))
    : { current: EMPTY_WATCHES };
  const model = $derived.by(() => {
    void state.current;
    void revision.current;
    return cardMenuModel(
      context,
      request(),
      { watches: watchState.current, shareOpens: actions.shareTool() === "ui.share.open" },
      actions,
    );
  });
  const entries = $derived(model?.entries.map(cardMenuEntry) ?? []);
  return {
    get model() {
      return model;
    },
    get entries() {
      return entries;
    },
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
  shell: SvelteShell,
  node: () => CardNode,
): Current<CardCapabilities> {
  const state = workspaceCurrent(shell.context.store, (now) => now);
  const caps = $derived.by(() => {
    const current = node();
    return effectiveCapabilities(current, selectReadOnly(state.current, current.id));
  });
  return {
    get current() {
      return caps;
    },
  };
}

/** An editable title on screen, as `EditableText.svelte` exports it. */
export interface TitleRef {
  readonly startEditing: () => unknown;
}

/**
 * Binds the editable title `title` of card `id` as a target of `ui.card.beginRename` (spec
 * 05-shell §4.3) while it is rendered.
 */
export function useTitleBinding(
  shell: SvelteShell,
  id: () => CardId,
  title: () => TitleRef | undefined,
): void {
  let unbind: (() => void) | undefined;
  watch(
    id,
    (now) => {
      unbind?.();
      unbind = shell.actions.bindTitle(now, () => title() ?? null);
    },
    { immediate: true },
  );
  onDestroy(() => unbind?.());
}

/** The event attributes of one element's card-menu entry points. */
export interface ContextMenuHandlers {
  readonly oncontextmenu: (event: MouseEvent) => void;
  readonly onkeydown: (event: KeyboardEvent) => void;
  readonly onpointerdown: (event: PointerEvent) => void;
  readonly onpointermove: (event: PointerEvent) => void;
  readonly onpointerup: () => void;
  readonly onpointercancel: () => void;
  readonly onclickcapture: (event: MouseEvent) => void;
}

/**
 * Every card-menu entry point of one element (spec 05-shell §3): right-click (at the pointer),
 * Shift+F10 or the ContextMenu key while it or a descendant has focus, and long-press (the click
 * after it is swallowed, its native `contextmenu` ignored). Text fields and the breadcrumb keep
 * the browser's menu. The element is the opener, where focus returns.
 */
export function contextMenuHandlers(shell: SvelteShell, id: () => CardId): ContextMenuHandlers {
  let element: HTMLElement | null = null;
  const open = (opener: HTMLElement, at?: PressPoint) =>
    shell.actions.openMenu({ cardId: id(), opener, trigger: "context", ...(at ? { at } : {}) });
  const press = createLongPress({
    onLongPress: (at) => {
      if (element) open(element, at);
    },
  });
  return {
    oncontextmenu: (event) => {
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
    onkeydown: (event) => {
      if (!isContextMenuKey(event) || keepsNativeContextMenu(event.target)) return;
      if (!(event.currentTarget instanceof HTMLElement)) return;
      event.preventDefault();
      event.stopPropagation();
      open(event.currentTarget);
    },
    onpointerdown: (event) => {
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
    onpointermove: (event) =>
      press.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY }),
    onpointerup: press.end,
    onpointercancel: press.end,
    onclickcapture: (event) => {
      if (!press.click()) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
