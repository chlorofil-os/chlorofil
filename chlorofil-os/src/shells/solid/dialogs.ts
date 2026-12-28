/** What the Solid shell's dialogs read, kept current by Solid; the rules are shell-common's. */
import { type Accessor, createMemo, createSignal, on, onCleanup } from "solid-js";
import {
  type CardId,
  type CardNode,
  type CardView,
  type FullContext,
  type Lazy,
  selectNode,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { useWorkspace } from "@/bindings/solid";
import { trashCounts } from "@/shell-common/dialogParts";
import { type SettingsRowModel, settingsRows, settingsTitle } from "@/shell-common/settings";
import { settingsViewOf } from "@/shell-common/settingsView";
import type { SolidShell } from "./shell";

/** A flag set by `flash` and cleared `ms` later (a "Copied" label). */
export function useFlash(ms: number): { readonly on: Accessor<boolean>; flash: () => void } {
  const [flag, setFlag] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    clearTimeout(timer);
  });
  return {
    on: flag,
    flash: () => {
      clearTimeout(timer);
      setFlag(true);
      timer = setTimeout(() => {
        setFlag(false);
      }, ms);
    },
  };
}

/** The workspace tree, re-read on every change. */
export function useTree(shell: SolidShell): Accessor<CardNode> {
  return useWorkspace(shell.context.store, (state) => state.tree);
}

/** What the Empty trash confirmation counts: the bin items and the links they leave broken. */
export function useTrashCounts(shell: SolidShell): Accessor<ReturnType<typeof trashCounts>> {
  const tree = useTree(shell);
  return createMemo(() => trashCounts(tree()));
}

/** The Settings dialog of a card (spec 05-shell §4.4). */
interface CardSettingsState {
  readonly node: Accessor<CardNode | undefined>;
  readonly title: Accessor<string>;
  readonly rows: Accessor<SettingsRowModel[]>;
  /** The type's `views.settings` (its worded one, if any), else undefined. */
  readonly view: Accessor<Lazy<CardView<FullContext>> | undefined>;
  readonly copied: Accessor<boolean>;
  readonly copyId: () => void;
}

/** The Settings dialog of card `id`: its fixed rows, the type's settings view, Copy card ID. */
export function useCardSettings(shell: SolidShell, id: CardId): CardSettingsState {
  const { store, config } = shell.context;
  const state = useWorkspace(store, (now) => now);
  const node = createMemo(() => selectNode(state().tree, id));
  const { on: copied, flash } = useFlash(2000);
  return {
    node,
    title: createMemo(() => {
      const now = node();
      return now ? settingsTitle(now) : "";
    }),
    rows: createMemo(() => {
      const now = node();
      return now ? settingsRows(config, state().tree, now) : [];
    }),
    view: createMemo(() => {
      const now = node();
      return now && settingsViewOf(now, config.strings);
    }),
    copied,
    copyId: () =>
      void copyText(id).then((ok) => {
        if (ok) flash();
      }),
  };
}
