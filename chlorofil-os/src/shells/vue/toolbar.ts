/**
 * The Vue shell's card toolbar and card menu entry points (spec 05-shell §3.1, §4.1, §4.2), for
 * `CardToolbar.vue`, `AddButton.vue`, `CardMenuButton.vue`, `CardMenu.vue` and the tiles and
 * title bar: the registry's tool list as a revision (controls re-check their tools when tools come
 * or go), the toolbar's model (shell-common/controls.ts `toolbarModel`, the type's toolbar
 * entries), Plus's entries, the card's capabilities, a title bound for `ui.card.beginRename`, and
 * the context-menu triggers of a tile or bar (right-click, Shift+F10 / ContextMenu, long-press).
 * The rules are shell-common's and the card actions' controller's.
 */
import {
  computed,
  type ComputedRef,
  onBeforeUnmount,
  onScopeDispose,
  type Ref,
  type ShallowRef,
  shallowRef,
  watch,
} from "vue";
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
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import { isContextMenuKey, keepsNativeContextMenu } from "@/lib/dom";
import { addEntries, templateChoices, toolbarModel } from "@/shell-common/controls";
import {
  type CardMenuModel,
  cardMenuModel,
  type CardMenuRequest,
  createLongPress,
  type PressPoint,
} from "@/shell-common/menuController";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { toolbarEntries } from "@/shell-common/typeEntries";
import { cardMenuEntry, type MenuButtonState, type MenuEntry, useMenuButton } from "./menu";
import type { VueShell } from "./shell";
import { useCardTypesRevision } from "./tiles";

/**
 * The id of the one card menu (spec 05-shell §3): `aria-controls` of every `⋮` while it is open.
 */
export const CARD_MENU_ID = "chlorofil-card-menu";

/** Changes whenever a tool is registered or removed, for anything that reads the tool list. */
export function useToolRevision(shell: VueShell): Readonly<ShallowRef<number>> {
  const revision = shallowRef(0);
  onScopeDispose(
    shell.context.registry.onListChanged(() => {
      revision.value += 1;
    }),
  );
  return revision;
}

/** What a card's toolbar shows. */
export interface ToolbarState {
  readonly model: ComputedRef<ReturnType<typeof toolbarModel>>;
  readonly typed: ComputedRef<ReturnType<typeof toolbarEntries>["shown"]>;
}

/**
 * The toolbar of `node` at `size` (spec 05-shell §4.1): Add, the type's toolbar entries, Share, the
 * last button (Open on a tile, Zoom out on the stage, none in the dock, §1.4), each shown,
 * disabled with its reason or left out by shell-common's rules; re-read on every workspace, tool
 * list and card type registry change (Plus offers a type registered later).
 */
export function useToolbar(
  shell: VueShell,
  node: () => CardNode,
  size: "thumbnail" | "full" | "dock",
): ToolbarState {
  const { registry, store, config } = shell.context;
  const revision = useToolRevision(shell);
  const types = useCardTypesRevision();
  const shareOpens = useControllerSelect(shell.actions, (now) => now.shareOpens);
  const state = useWorkspace(store, (now) => now);
  const model = computed(() => {
    void revision.value;
    void types.value;
    void state.value;
    void shareOpens.value;
    return toolbarModel(registry, config.strings, node(), size, shell.actions.shareTool());
  });
  const typed = computed(() => {
    void revision.value;
    const current = node();
    const tree = state.value.tree;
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
  shell: VueShell,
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
  readonly many: ComputedRef<boolean>;
  readonly entries: () => MenuEntry[];
}

/**
 * Plus on `node` (spec 05-shell §4.2): a menu button whose activation, with at most one entry the
 * card accepts now, adds it (or does nothing) without a menu; `many` follows the store.
 */
export function useAddButton(
  shell: VueShell,
  node: () => CardNode,
  types: () => readonly CardTypeDef[],
  onAdd?: (id: CardId) => void,
): AddButtonState {
  const { registry, store } = shell.context;
  const tree = useWorkspace(store, (state) => state.tree);
  const many = computed(
    () => types().length + templateChoices(registry, node(), tree.value).length > 1,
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
  shell: VueShell,
  id: () => CardId,
): { readonly copied: Readonly<Ref<boolean>>; readonly share: () => void } {
  const copied = shallowRef(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onScopeDispose(() => clearTimeout(timer));
  return {
    copied,
    share: () =>
      void shell.actions.shareButton(id()).then((ok) => {
        if (!ok) return;
        copied.value = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          copied.value = false;
        }, 2000);
      }),
  };
}

/** What the open card menu draws. */
export interface CardMenuState {
  readonly model: ComputedRef<CardMenuModel | null>;
  readonly entries: ComputedRef<MenuEntry[]>;
  /** Focus after a close without a choice: the opener, else the stage heading. */
  readonly returnFocus: () => void;
}

/**
 * The card menu of `request` (spec 05-shell §3.1, §4.10): the shared model (`cardMenuModel`: the
 * card's items, or the bulk menu of a selection it heads), re-read on every workspace, tool list
 * and watch change.
 */
export function useCardMenu(
  shell: VueShell,
  request: () => CardMenuRequest<HTMLElement>,
): CardMenuState {
  const { context, actions, watches } = shell;
  const state = useWorkspace(context.store, (now) => now);
  const revision = useToolRevision(shell);
  const watchState = shallowRef(watches?.get() ?? EMPTY_WATCHES);
  if (watches) {
    onScopeDispose(
      watches.subscribe(() => {
        watchState.value = watches.get();
      }),
    );
  }
  const model = computed(() => {
    void state.value;
    void revision.value;
    return cardMenuModel(
      context,
      request(),
      { watches: watchState.value, shareOpens: actions.shareTool() === "ui.share.open" },
      actions,
    );
  });
  return {
    model,
    entries: computed(() => model.value?.entries.map(cardMenuEntry) ?? []),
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
  shell: VueShell,
  node: () => CardNode,
): ComputedRef<CardCapabilities> {
  const state = useWorkspace(shell.context.store, (now) => now);
  return computed(() => {
    const current = node();
    return effectiveCapabilities(current, selectReadOnly(state.value, current.id));
  });
}

/** An editable title on screen, as `EditableText.vue` exposes it. */
export interface TitleRef {
  readonly startEditing: () => unknown;
}

/**
 * Binds the editable title `title` of card `id` as a target of `ui.card.beginRename` (spec 05-shell
 * §4.3) while it is rendered.
 */
export function useTitleBinding(
  shell: VueShell,
  id: () => CardId,
  title: Readonly<Ref<TitleRef | null>>,
): void {
  let unbind: (() => void) | undefined;
  watch(
    id,
    (now) => {
      unbind?.();
      unbind = shell.actions.bindTitle(now, () => title.value);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => unbind?.());
}

/** The event handlers of one element's card-menu entry points. */
export interface ContextMenuHandlers {
  readonly onContextmenu: (event: MouseEvent) => void;
  readonly onKeydown: (event: KeyboardEvent) => void;
  readonly onPointerdown: (event: PointerEvent) => void;
  readonly onPointermove: (event: PointerEvent) => void;
  readonly onPointerup: () => void;
  readonly onPointercancel: () => void;
  readonly onClickCapture: (event: MouseEvent) => void;
}

/**
 * Every card-menu entry point of one element (spec 05-shell §3): right-click (at the pointer),
 * Shift+F10 or the ContextMenu key while it or a descendant has focus, and long-press (the click
 * after it is swallowed, its native `contextmenu` ignored). Text fields and the breadcrumb keep the
 * browser's menu. The element is the opener, where focus returns.
 */
export function contextMenuHandlers(shell: VueShell, id: () => CardId): ContextMenuHandlers {
  let element: HTMLElement | null = null;
  const open = (opener: HTMLElement, at?: PressPoint) =>
    shell.actions.openMenu({ cardId: id(), opener, trigger: "context", ...(at ? { at } : {}) });
  const press = createLongPress({
    onLongPress: (at) => {
      if (element) open(element, at);
    },
  });
  return {
    onContextmenu: (event) => {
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
    onKeydown: (event) => {
      if (!isContextMenuKey(event) || keepsNativeContextMenu(event.target)) return;
      if (!(event.currentTarget instanceof HTMLElement)) return;
      event.preventDefault();
      event.stopPropagation();
      open(event.currentTarget);
    },
    onPointerdown: (event) => {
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
    onPointermove: (event) =>
      press.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY }),
    onPointerup: press.end,
    onPointercancel: press.end,
    onClickCapture: (event) => {
      if (!press.click()) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
