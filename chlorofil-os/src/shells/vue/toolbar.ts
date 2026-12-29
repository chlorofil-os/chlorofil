/**
 * Vue bindings for the card toolbar, Plus, the card menu and the editable titles; the rules are
 * shell-common's.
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
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import { cardMenuEvents } from "@/shell-common/contextMenu";
import { addEntries, templateChoices, toolbarModel } from "@/shell-common/controls";
import {
  type CardMenuModel,
  cardMenuModel,
  type CardMenuRequest,
} from "@/shell-common/menuController";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { toolbarEntries } from "@/shell-common/typeEntries";
import { cardMenuEntry, type MenuButtonState, type MenuEntry, useMenuButton } from "./menu";
import { useFlash } from "./dialogs";
import type { VueShell } from "./shell";
import { useCardTypesRevision } from "./tiles";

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

interface ToolbarState {
  readonly model: ComputedRef<ReturnType<typeof toolbarModel>>;
  readonly typed: ComputedRef<ReturnType<typeof toolbarEntries>["shown"]>;
}

/**
 * The toolbar of `node` at `size`, re-read on every workspace, tool list and card type registry
 * change (Plus offers a type registered later).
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

/** Plus's menu entries on `node`; each adds through the card actions. */
function addMenuEntries(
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

interface AddButtonState {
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

/** Share's "copied" label for 2s after a copy, and its click. */
export function useShareButton(
  shell: VueShell,
  id: () => CardId,
): { readonly copied: Readonly<Ref<boolean>>; readonly share: () => void } {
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
  readonly model: ComputedRef<CardMenuModel | null>;
  readonly entries: ComputedRef<MenuEntry[]>;
  /** Focus after a close without a choice: the opener, else the stage heading. */
  readonly returnFocus: () => void;
}

/** The card menu of `request`, re-read on every workspace, tool list and watch change. */
export function useCardMenu(
  shell: VueShell,
  request: () => CardMenuRequest<HTMLElement>,
): CardMenuState {
  const { context, actions, watches } = shell;
  const state = useWorkspace(context.store, (now) => now);
  const revision = useToolRevision(shell);
  const watchState = shallowRef(watches.get());
  onScopeDispose(
    watches.subscribe(() => {
      watchState.value = watches.get();
    }),
  );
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

/** The card's capabilities now: its type's, less what read-only takes away. */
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
 * Binds the editable title `title` of card `id` as a target of `ui.card.beginRename` while it is
 * rendered.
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

/** Every card-menu entry point of one element (contextMenu.ts), to spread onto it. */
export function contextMenuHandlers(shell: VueShell, id: () => CardId) {
  const on = cardMenuEvents(shell.actions, id);
  return {
    onContextmenu: on.contextmenu,
    onKeydown: on.keydown,
    onPointerdown: on.pointerdown,
    onPointermove: on.pointermove,
    onPointerup: on.pointerup,
    onPointercancel: on.pointercancel,
    onClickCapture: on.clickCapture,
  };
}
