/**
 * Card watches in every shell (plan decision 103, spec 05-shell §3, §5): the Watch controls of a
 * card (card menu, the Web Components shell's workspace menu, palette), each a `workspace.watch`
 * call with caller `ui`, and the rows of the Notification settings' "Watching" list.
 * Framework-free; the watch state is the backend services' (core/browser/services.ts `WatchesApi`).
 */
import {
  type CardNode,
  type CommandRegistry,
  type JsonObject,
  liveChildren,
  type PaletteCommand,
  selectNode,
} from "@/core";
import { matchText } from "@/core/search";
import { EMPTY_WATCHES, type WatchState, watchOf } from "@/core/notifications";
import type { WatchesApi } from "@/core/browser/services";
import type { ShellStrings } from "./strings";

/** The watch tool every control calls. */
export const WATCH_TOOL = "workspace.watch";

/**
 * One Watch control: `watch` = "Watch" or "Stop watching", `subtree` = the "Watch subtree"
 * checkbox (checked while the watch covers the subtree; choosing it toggles that).
 */
export interface WatchItem {
  readonly key: "watch" | "subtree";
  readonly label: string;
  readonly role: "menuitem" | "menuitemcheckbox";
  readonly checked?: boolean;
  readonly args: JsonObject;
}

/**
 * The Watch controls of `node`: none while `workspace.watch` refuses caller `ui` (no backend with
 * feature `notifications`) or the watch list has not been read yet (so "Watch" never shows for a
 * card already watched); "Watch" or "Stop watching" by `watches`; "Watch subtree" on a card with
 * children.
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
 * The palette's Watch commands for the focused card (spec 05-shell §7): "Watch" or "Stop watching",
 * and "Watch card and subtree" unless the watch already covers it; matched by title like the other
 * commands.
 */
export function watchCommands(
  registry: CommandRegistry,
  strings: ShellStrings,
  focused: CardNode | undefined,
  watches: WatchState,
  query: string,
  target: string,
): PaletteCommand[] {
  if (!focused) return [];
  const q = query.trim().toLowerCase();
  return watchItems(registry, strings, focused, watches).flatMap((item) => {
    if (item.key === "subtree" && item.checked) return [];
    const title = item.key === "subtree" ? strings.watchSubtreeCommand : item.label;
    const match = q ? matchText(title, q) : undefined;
    if (q && !match) return [];
    return [
      {
        key: `watch:${item.key}`,
        tool: WATCH_TOOL,
        title,
        target,
        args: item.args,
        fields: [],
        ...(match ? { match } : {}),
      },
    ];
  });
}

/** One row of the "Watching" list. */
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
 * A `WatchesApi` that follows the active workspace: every call goes to `current()`
 * (undefined: no watches, an empty state), and a subscriber moves to the new workspace's watches
 * on each `switched` signal, called once then. `put` and `remove` reject without watches.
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
