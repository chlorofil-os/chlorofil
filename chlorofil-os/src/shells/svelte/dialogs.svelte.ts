/** What the Svelte shell's dialogs read, kept current by Svelte; the rules are shell-common's. */
import { onDestroy } from "svelte";
import {
  type CardId,
  type CardNode,
  type CardView,
  type FullContext,
  type Lazy,
  selectNode,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { trashCounts } from "@/shell-common/dialogParts";
import { type SettingsRowModel, settingsRows, settingsTitle } from "@/shell-common/settings";
import { settingsViewOf } from "@/shell-common/settingsView";
import { type Current, workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** A flag set by `flash` and cleared `ms` later (a "Copied" label). */
interface Flash {
  readonly on: boolean;
  readonly flash: () => void;
}

/** A flag set by `flash` and cleared `ms` later, until the component is destroyed. */
export function useFlash(ms: number): Flash {
  let on = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));
  return {
    get on() {
      return on;
    },
    flash: () => {
      clearTimeout(timer);
      on = true;
      timer = setTimeout(() => {
        on = false;
      }, ms);
    },
  };
}

/** The workspace tree, re-read on every change. */
export function useTree(shell: SvelteShell): Current<CardNode> {
  return workspaceCurrent(shell.context.store, (state) => state.tree);
}

/** What the Empty trash confirmation counts: the bin items and the links they leave broken. */
export function useTrashCounts(shell: SvelteShell): Current<ReturnType<typeof trashCounts>> {
  const tree = useTree(shell);
  const counts = $derived(trashCounts(tree.current));
  return {
    get current() {
      return counts;
    },
  };
}

/** The Settings dialog of a card (spec 05-shell §4.4). */
interface CardSettingsState {
  readonly node: CardNode | undefined;
  readonly title: string;
  readonly rows: SettingsRowModel[];
  /** The type's `views.settings` (its worded one, if any), else undefined. */
  readonly view: Lazy<CardView<FullContext>> | undefined;
  readonly copied: boolean;
  readonly copyId: () => void;
}

/** The Settings dialog of card `id`: its fixed rows, the type's settings view, Copy card ID. */
export function useCardSettings(shell: SvelteShell, id: CardId): CardSettingsState {
  const { store, config } = shell.context;
  const state = workspaceCurrent(store, (now) => now);
  const node = $derived(selectNode(state.current.tree, id));
  const flash = useFlash(2000);
  const title = $derived(node ? settingsTitle(node) : "");
  const rows = $derived(node ? settingsRows(config, state.current.tree, node) : []);
  const view = $derived(node && settingsViewOf(node, config.strings));
  return {
    get node() {
      return node;
    },
    get title() {
      return title;
    },
    get rows() {
      return rows;
    },
    get view() {
      return view;
    },
    get copied() {
      return flash.on;
    },
    copyId: () =>
      void copyText(id).then((ok) => {
        if (ok) flash.flash();
      }),
  };
}
