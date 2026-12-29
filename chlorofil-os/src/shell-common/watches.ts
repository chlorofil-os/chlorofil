/**
 * Card watches in every shell (spec 05-shell §3, §5): a card's Watch controls, and the rows of the
 * settings' "Watching" list.
 */
import {
  type CardNode,
  type CommandRegistry,
  type JsonObject,
  liveChildren,
  type PaletteCommand,
  selectNode,
} from "@/core";
import { EMPTY_WATCHES, type WatchState, watchOf } from "@/core/notifications";
import type { WatchesApi } from "@/core/browser/services";
import type { ShellStrings } from "./strings";

/** The watch tool every control calls. */
export const WATCH_TOOL = "workspace.watch";

/**
 * One Watch control: `watch` = "Watch" or "Stop watching", `subtree` = the "Watch subtree" checkbox
 * (checked while the watch covers the subtree; choosing it toggles that).
 */
interface WatchItem {
  readonly key: "watch" | "subtree";
  readonly label: string;
  readonly role: "menuitem" | "menuitemcheckbox";
  readonly checked?: boolean;
  readonly args: JsonObject;
}

/**
 * The Watch controls of `node`: none while `workspace.watch` refuses (no backend with
 * notifications) or the watch list has not been read yet (so "Watch" never shows for a card already
 * watched); "Watch subtree" on a card with children only.
 */
export function watchItems(
  registry: CommandRegistry,
  strings: ShellStrings,
  node: CardNode,
  watches: WatchState,
): WatchItem[] {
  const cardId = node.id;
  if (!watches.loaded) return [];
  if (registry.checkCall(WATCH_TOOL, { cardId, watching: false }, "ui") !== true) return [];
  const watch = watchOf(watches, cardId);
  const items: WatchItem[] = [
    watch
      ? {
          key: "watch",
          label: strings.unwatch,
          role: "menuitem",
          args: { cardId, watching: false },
        }
      : {
          key: "watch",
          label: strings.watch,
          role: "menuitem",
          args: { cardId, watching: true, subtree: false },
        },
  ];
  if (liveChildren(node).length > 0) {
    const subtree = watch?.subtree === true;
    items.push({
      key: "subtree",
      label: strings.watchSubtree,
      role: "menuitemcheckbox",
      checked: subtree,
      args: { cardId, watching: true, subtree: !subtree },
    });
  }
  return items;
}

/**
 * The palette's Watch commands for the focused card; "Watch card and subtree" unless the watch
 * already covers it.
 */
export function watchCommands(
  registry: CommandRegistry,
  strings: ShellStrings,
  focused: CardNode,
  watches: WatchState,
  target: string,
): PaletteCommand[] {
  return watchItems(registry, strings, focused, watches)
    .filter((item) => !item.checked)
    .map((item) => ({
      key: `watch:${item.key}`,
      tool: WATCH_TOOL,
      title: item.key === "subtree" ? strings.watchSubtreeCommand : item.label,
      target,
      args: item.args,
      fields: [],
    }));
}

export interface WatchRow {
  readonly id: string;
  readonly cardId: string;
  /** The card's title here, else `watchingCardGone`. */
  readonly title: string;
  /** The card is in this workspace's tree here (its title opens it). */
  readonly here: boolean;
  readonly subtree: boolean;
  readonly inaccessible: boolean;
}

/** The "Watching" rows of `watches`, in their order (newest first). */
export function watchRows(watches: WatchState, tree: CardNode, strings: ShellStrings): WatchRow[] {
  return watches.items.map((watch) => {
    const node = selectNode(tree, watch.cardId);
    return {
      id: watch.id,
      cardId: watch.cardId,
      title: node?.title ?? strings.watchingCardGone,
      here: !!node,
      subtree: watch.subtree,
      inaccessible: watch.inaccessible === true,
    };
  });
}

/**
 * A `WatchesApi` that follows the active workspace: every call goes to `current()` (undefined: no
 * watches, an empty state), and a subscriber moves to the new workspace's watches on each
 * `switched` signal, called once then. `put` and `remove` reject without watches.
 */
export function followWatches(
  current: () => WatchesApi | undefined,
  switched: (listener: () => void) => () => void,
): WatchesApi {
  const none = () => Promise.reject(new Error("No card watches in this workspace."));
  return {
    get: () => current()?.get() ?? EMPTY_WATCHES,
    subscribe: (listener) => {
      let off = current()?.subscribe(listener) ?? (() => undefined);
      const offSwitch = switched(() => {
        off();
        off = current()?.subscribe(listener) ?? (() => undefined);
        listener();
      });
      return () => {
        off();
        offSwitch();
      };
    },
    refresh: () => current()?.refresh() ?? Promise.resolve(),
    put: (cardId, subtree) => current()?.put(cardId, subtree) ?? none(),
    remove: (id) => current()?.remove(id) ?? none(),
  };
}
