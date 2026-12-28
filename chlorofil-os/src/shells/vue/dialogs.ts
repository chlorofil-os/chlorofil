/** What the Vue shell's dialogs read, kept current by Vue; the rules are shell-common's. */
import { computed, type ComputedRef, onScopeDispose, type Ref, ref, shallowRef } from "vue";
import {
  type CardId,
  type CardNode,
  type CardView,
  type FullContext,
  type Lazy,
  selectNode,
  type Value,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { useWorkspace } from "@/bindings/vue";
import { trashCounts } from "@/shell-common/dialogParts";
import { type SettingsRowModel, settingsRows, settingsTitle } from "@/shell-common/settings";
import { settingsViewOf } from "@/shell-common/settingsView";
import type { VueShell } from "./shell";

/** A flag set by `flash` and cleared `ms` later (a "Copied" label). */
export function useFlash(ms: number): { readonly on: Readonly<Ref<boolean>>; flash: () => void } {
  const on = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onScopeDispose(() => clearTimeout(timer));
  return {
    on,
    flash: () => {
      clearTimeout(timer);
      on.value = true;
      timer = setTimeout(() => {
        on.value = false;
      }, ms);
    },
  };
}

/** The workspace tree, re-read on every change. */
export function useTree(shell: VueShell): Readonly<Ref<CardNode>> {
  return useWorkspace(shell.context.store, (state) => state.tree);
}

/** What the Empty trash confirmation counts: the bin items and the links they leave broken. */
export function useTrashCounts(shell: VueShell): ComputedRef<ReturnType<typeof trashCounts>> {
  const tree = useTree(shell);
  return computed(() => trashCounts(tree.value));
}

/** The Settings dialog of a card (spec 05-shell §4.4). */
interface CardSettingsState {
  readonly node: ComputedRef<CardNode | undefined>;
  readonly title: ComputedRef<string>;
  readonly rows: ComputedRef<SettingsRowModel[]>;
  /** The type's `views.settings` (its worded one, if any), else undefined. */
  readonly view: ComputedRef<Lazy<CardView<FullContext>> | undefined>;
  readonly copied: Readonly<Ref<boolean>>;
  readonly copyId: () => void;
}

/** The Settings dialog of card `id`: its fixed rows, the type's settings view, Copy card ID. */
export function useCardSettings(shell: VueShell, id: CardId): CardSettingsState {
  const { store, config } = shell.context;
  const state = useWorkspace(store, (now) => now);
  const node = computed(() => selectNode(state.value.tree, id));
  const { on, flash } = useFlash(2000);
  return {
    node,
    title: computed(() => (node.value ? settingsTitle(node.value) : "")),
    rows: computed(() => (node.value ? settingsRows(config, state.value.tree, node.value) : [])),
    view: computed(() => node.value && settingsViewOf(node.value, config.strings)),
    copied: on,
    copyId: () =>
      void copyText(id).then((ok) => {
        if (ok) flash();
      }),
  };
}

/** A core `Value` as a `shallowRef`, set on every change until the scope ends. */
export function useValueRef<T>(value: Value<T>): Readonly<Ref<T>> {
  const current = shallowRef(value.get()) as Ref<T>;
  onScopeDispose(
    value.subscribe((next) => {
      current.value = next;
    }),
  );
  return current;
}
