/**
 * The built-in `activity` type (spec 02-card-types §4, 05-shell §5.2, decisions 187, 220): the
 * workspace's recent changes as a card, in place of a dialog. One card under the root, which the
 * workspace menu's "Activity" (`ui.activity.open`) focuses, creating it first when there is none;
 * Plus never offers it. Its framework-free views read the shell's feed (`ctx.activity`: this
 * device's audit log, or the backend's with `features.activity`), not its data, so its data is
 * `{}` and its summary carries no facts; both re-read the feed whenever it may have changed. The
 * tile counts the recent changes and names the newest; the full view lists the newest 50 as the
 * trash lists its items (DS §3.11 rows): what happened, when and who, the cards touched as links
 * that open them (plain text for a card gone since), and Undo on the entry `workspace.undo` would
 * reverse now. Worded by the shell's `strings` (spec 05-shell §1.2).
 */
import {
  ACTIVITY_TYPE,
  type ActivityEntry,
  type ActivityFeed,
  type CardTypeDef,
  type CardView,
  type FullContext,
  getCardType,
  isPlainObject,
  isRefusal,
  type ThumbnailContext,
} from "@/core";
import { cn } from "@/lib/cn";
import { ACTIVITY_LIMIT } from "@/shell-common/activity";
import { focusRing, rowListActions, rowListItem, rowListText } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { h, iconElement, reconcile } from "@/shell-common/dom";
import {
  counted,
  DEFAULT_SHELL_STRINGS,
  localDateTime,
  refusalText,
  type ShellStrings,
} from "@/shell-common/strings";
import { fitCount, tileHasRoom } from "@/shell-common/tiles";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import { iconEmptyState, oncePerStrings } from "./drawn";
import { INLINE_ICONS } from "./inlineIcons";

/** The activity card's data: none; the changes come from the shell's feed. */
export type ActivityData = Readonly<Record<string, never>>;

/** The tile's count line (20px and a 4px gap) and an entry's two lines (20 + 16px, 4px apart). */
const ACTIVITY_COUNT = 24;
const ACTIVITY_ENTRY = 36;
const ACTIVITY_GAP = 4;

/**
 * The feed's newest entries for a mount: `onEntries` with each read, re-read on every change the
 * feed reports; `follow` takes the context's feed (subscribing again when it is another one),
 * `stop` ends it.
 */
function feedReader(onEntries: (entries: readonly ActivityEntry[]) => void): {
  follow: (feed: ActivityFeed | undefined) => void;
  stop: () => void;
} {
  let current: ActivityFeed | undefined;
  let off: (() => void) | undefined;
  let run = 0;
  const stop = () => {
    run += 1;
    off?.();
    off = undefined;
    current = undefined;
  };
  return {
    follow(feed) {
      if (feed === current) return;
      stop();
      current = feed;
      if (!feed) return;
      const load = () => {
        const mine = ++run;
        void feed.list(ACTIVITY_LIMIT).then((list) => {
          if (mine === run) onEntries(list);
        });
      };
      load();
      off = feed.subscribe(load);
    },
    stop,
  };
}

/** "<time> · <who>" of an entry: the actor's name, else its kind's word ("You" for the user). */
function whenWho(strings: ShellStrings, entry: ActivityEntry): string {
  return `${localDateTime(entry.at)} · ${entry.actor.name ?? strings.activityActors[entry.actor.kind]}`;
}

/**
 * Tile body: "N recent changes", then the newest entries that fit the tile's height (`ctx.tile`,
 * decision 215; without one, the newest), each its text and "<time> · <who>"; or the empty copy.
 * Nothing until the first read.
 */
const activityThumbnail = (strings: ShellStrings): CardView<ThumbnailContext> => ({
  mount(container, first) {
    let ctx = first;
    let entries: readonly ActivityEntry[] | null = null;
    let shown: Element | null = null;
    let key = "";
    const paint = () => {
      if (entries === null) return;
      const rows = ctx.tile
        ? fitCount(ctx.tile.height - ACTIVITY_COUNT, ACTIVITY_ENTRY, ACTIVITY_GAP)
        : 1;
      const room = tileHasRoom(ctx.tile);
      const visible = entries.slice(0, rows);
      const nextKey = JSON.stringify([
        entries.length,
        room,
        visible.map((e) => [e.id, e.summary, whenWho(strings, e)]),
      ]);
      if (shown && nextKey === key) return;
      key = nextKey;
      let el: Element;
      if (entries.length === 0) {
        el = iconEmptyState(INLINE_ICONS.history, strings.activityEmpty, true, room);
      } else {
        const list = h("ul", { class: "flex min-h-0 flex-col gap-1" });
        for (const entry of visible) {
          list.append(
            h(
              "li",
              { "data-activity-row": "", class: "flex min-w-0 flex-col" },
              h(
                "p",
                { class: "truncate text-sm font-medium text-foreground", title: entry.summary },
                entry.summary,
              ),
              h("p", { class: "truncate text-xs text-muted-foreground" }, whenWho(strings, entry)),
            ),
          );
        }
        el = h(
          "div",
          { "data-activity-tile": "", class: "flex h-full min-h-0 flex-col gap-1 overflow-hidden" },
          h(
            "p",
            { class: "text-sm text-card-foreground" },
            counted(entries.length, strings.activityCountOne, strings.activityCount),
          ),
          list,
        );
      }
      if (shown) shown.replaceWith(el);
      else container.append(el);
      shown = el;
    };
    const reader = feedReader((list) => {
      entries = list;
      paint();
    });
    reader.follow(ctx.activity);
    return {
      update(next) {
        ctx = next;
        reader.follow(ctx.activity);
        paint();
      },
      unmount() {
        reader.stop();
        shown?.remove();
        shown = null;
      },
    };
  },
});

/** A row of the full view with what to release when it goes (the shell-drawn icon). */
interface Row {
  readonly el: HTMLLIElement;
  readonly unmount: () => void;
}

/**
 * One change: the icon of the first card it touched (the history icon when that card is gone),
 * what happened, "<time> · <who>", the cards as links (a card that is missing or not readable is
 * plain text), and Undo while `workspace.undo` would reverse it.
 */
function activityRow(
  ctx: FullContext,
  strings: ShellStrings,
  entry: ActivityEntry,
  onUndo: (entry: ActivityEntry) => void,
): Row {
  const reads = entry.cards.map((card) => ({ card, read: ctx.resolve({ ref: card.id }) }));
  const first = reads[0]?.read;
  const def = first?.state === "ok" ? getCardType(first.card.meta.type) : undefined;
  const slot = h("span", { class: "inline-flex shrink-0 text-muted-foreground" });
  let icon: { unmount: () => void } | undefined;
  if (def) icon = ctx.mountIcon(slot, def.icon, 16);
  else slot.append(iconElement(INLINE_ICONS.history, undefined, 16));
  const meta = h(
    "p",
    { class: "flex flex-wrap gap-x-2 text-xs text-muted-foreground" },
    h("span", {}, whenWho(strings, entry)),
  );
  for (const { card, read } of reads) {
    if (read.state === "ok" || read.state === "inBin") {
      const open = h(
        "button",
        {
          type: "button",
          "data-activity-card": card.id,
          class: cn("rounded-sm text-primary underline-offset-2 hover:underline", focusRing),
        },
        card.title,
      );
      open.addEventListener("click", () => {
        ctx.navigate(card.id);
      });
      meta.append(open);
    } else {
      meta.append(h("span", {}, card.title));
    }
  }
  let actions: HTMLElement | null = null;
  if (entry.undoable) {
    const undo = textButton(strings.undo, "secondary", { "data-activity-undo": "" });
    undo.addEventListener("click", () => onUndo(entry));
    actions = h("div", { class: rowListActions }, undo);
  }
  const el = h(
    "li",
    { "data-activity-entry": entry.id, "data-actor": entry.actor.kind, class: rowListItem },
    slot,
    h(
      "div",
      { class: rowListText },
      h(
        "p",
        { class: "truncate text-sm font-medium text-foreground", title: entry.summary },
        entry.summary,
      ),
      meta,
    ),
    actions,
  );
  return { el, unmount: () => icon?.unmount() };
}

/** What a row shows, so a row is made again only when it changes. */
function rowKey(ctx: FullContext, strings: ShellStrings, entry: ActivityEntry): string {
  const reads = entry.cards.map((card) => {
    const read = ctx.resolve({ ref: card.id });
    return [card.id, card.title, read.state, read.state === "ok" ? read.card.meta.type : ""];
  });
  return JSON.stringify([entry.id, entry.summary, whenWho(strings, entry), entry.undoable, reads]);
}

/**
 * Full view: the newest changes as rows (the trash's row style), or the empty state; nothing until
 * the first read. A refused Undo shows its reason above the list.
 */
const activityFull = (strings: ShellStrings): CardView<FullContext<ActivityData>> => ({
  mount(container, first) {
    let ctx: FullContext<ActivityData> = first;
    let entries: readonly ActivityEntry[] | null = null;
    const error = h("p", {
      "aria-live": "polite",
      class: "text-sm text-destructive empty:hidden",
    });
    const list = h("ol", {
      "data-activity-list": "",
      role: "list",
      class: "rounded-md border border-border bg-card",
    });
    const empty = iconEmptyState(INLINE_ICONS.history, strings.activityEmpty, false);
    const root = h("div", { class: "flex flex-col gap-4" }, error);
    const rows = new Map<string, HTMLLIElement>();
    const releases = new WeakMap<Element, () => void>();
    const undo = (entry: ActivityEntry) => {
      const feed = ctx.activity;
      if (!feed) return;
      void feed.undo(entry).then((outcome) => {
        error.textContent = isRefusal(outcome) ? refusalText(strings, outcome) : "";
      });
    };
    const paint = () => {
      if (entries === null) return;
      if (!root.isConnected) container.append(root);
      if (entries.length === 0) {
        list.remove();
        if (empty.parentElement !== root) root.append(empty);
        return;
      }
      empty.remove();
      if (list.parentElement !== root) root.append(list);
      const byKey = new Map(entries.map((entry) => [rowKey(ctx, strings, entry), entry]));
      reconcile(
        list,
        [...byKey.keys()],
        rows,
        (key) => {
          const entry = byKey.get(key);
          if (!entry) return h("li");
          const row = activityRow(ctx, strings, entry, undo);
          releases.set(row.el, row.unmount);
          return row.el;
        },
        (el) => releases.get(el)?.(),
      );
    };
    const reader = feedReader((next) => {
      entries = next;
      paint();
    });
    reader.follow(ctx.activity);
    return {
      update(next) {
        ctx = next;
        reader.follow(ctx.activity);
        paint();
      },
      unmount() {
        reader.stop();
        for (const el of rows.values()) releases.get(el)?.();
        rows.clear();
        root.remove();
      },
    };
  },
});

/** The activity views worded by `strings`, made once per strings object (the host picks them). */
export const activityViews: WordedViews<ActivityData> = oncePerStrings((strings) => ({
  thumbnail: activityThumbnail(strings),
  full: activityFull(strings),
}));

/**
 * A singleton without children that stays where it is made (`canMoveOut` off) and is not copied;
 * its summary is the label only, so it adds nothing to a rollup.
 */
export const activityType: CardTypeDef<ActivityData> = {
  type: ACTIVITY_TYPE,
  label: "Activity",
  icon: { name: "history" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is ActivityData =>
    isPlainObject(data) && Object.keys(data).length === 0,
  acceptsChildren: false,
  singleton: true,
  defaultCapabilities: { canMoveOut: false, canCopy: false },
  suggestTitle: () => "Activity",
  summarize: () => ({ text: "Recent changes" }),
  views: activityViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(activityType, activityViews);
