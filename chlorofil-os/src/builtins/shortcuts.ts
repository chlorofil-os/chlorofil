/**
 * The built-in `shortcuts` type (spec 02-card-types §4, 05-shell §6.2, decisions 204, 220): the
 * keyboard shortcut list as a card, in place of a dialog. One card under the root, which the
 * workspace menu's "Keyboard shortcuts", `?` and Ctrl/Cmd+/ (`ui.shortcuts.open`) focus, creating
 * it first when there is none; Plus never offers it. Its framework-free views read the shell's
 * shortcut rows (`shortcutSections`, the single source) and its full view the device's single-key
 * switch (`ctx.singleKeys`, WCAG 2.1.4), not its data, so its data is `{}`. The tile counts the
 * shortcuts and lists rows with distinct chords, then how many it leaves out; the full view holds
 * the checkbox above the groups, laid out in columns that fill the card's width, and does not
 * scroll on its own (the stage body is the one scroller). Worded by the shell's `strings` (spec
 * 05-shell §1.2), with the platform's modifier names.
 */
import {
  type CardTypeDef,
  type CardView,
  type FullContext,
  isPlainObject,
  isRefusal,
  SHORTCUTS_TYPE,
  type ThumbnailContext,
} from "@/core";
import { fieldCheckbox, keyCap } from "@/shell-common/classes";
import { h } from "@/shell-common/dom";
import { type ShortcutRow, shortcutSections } from "@/shell-common/shortcuts";
import { counted, DEFAULT_SHELL_STRINGS, fill, type ShellStrings } from "@/shell-common/strings";
import { fitCount } from "@/shell-common/tiles";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import { drawnView, oncePerStrings } from "./drawn";

/** The shortcuts card's data: none; the rows come from the shell's keymap. */
export type ShortcutsData = Readonly<Record<string, never>>;

/**
 * How many rows the tile lists without a `ctx.tile`: what fills a 288×320 tile under the count
 * line.
 */
const TILE_ROWS = 8;

/**
 * The tile's count and "+N more" lines with their gaps (2 × (16 + 8)px), a row (22px) and its gap
 * (4px).
 */
const TILE_LINES = 48;
const TILE_ROW = 22;
const TILE_ROW_GAP = 4;

/** The first `limit` rows in list order whose chord no earlier pick has. */
function distinctRows(rows: readonly ShortcutRow[], limit: number): readonly ShortcutRow[] {
  const seen = new Set<string>();
  const picked: ShortcutRow[] = [];
  for (const row of rows) {
    if (picked.length === limit) break;
    if (seen.has(row.keys)) continue;
    seen.add(row.keys);
    picked.push(row);
  }
  return picked;
}

/**
 * A row's chords as separate key caps: chords of one row (`" / "`-joined by `shortcutSections`)
 * get a muted slash between their caps, so "Ctrl+/" and "?" do not read as one cap.
 */
function keysOf(keys: string): HTMLElement {
  const el = h("span", { class: "flex shrink-0 items-center gap-1" });
  keys.split(" / ").forEach((chord, i) => {
    if (i > 0) el.append(h("span", { class: "text-xs text-muted-foreground" }, "/"));
    el.append(h("kbd", { class: keyCap }, chord));
  });
  return el;
}

/**
 * Tile body: "N shortcuts", rows with distinct chords (what it does, the chord), as many as the
 * tile's height holds (`ctx.tile`, decision 215), "+N more".
 */
const shortcutsThumbnail = (strings: ShellStrings) => {
  const limitOf = (ctx: ThumbnailContext) =>
    ctx.tile ? fitCount(ctx.tile.height - TILE_LINES, TILE_ROW, TILE_ROW_GAP) : TILE_ROWS;
  return drawnView<ThumbnailContext>(
    (ctx) => String(limitOf(ctx)),
    (ctx) => {
      const rows = shortcutSections(strings).flatMap((section) => section.rows);
      const shown = distinctRows(rows, limitOf(ctx));
      const left = rows.length - shown.length;
      const list = h("ul", { class: "flex min-h-0 flex-col gap-1" });
      for (const row of shown) {
        list.append(
          h(
            "li",
            {
              "data-shortcut-row": "",
              class: "flex items-center justify-between gap-2 text-xs text-foreground",
            },
            h("span", { class: "min-w-0 truncate", title: row.label }, row.label),
            keysOf(row.keys),
          ),
        );
      }
      const el = h(
        "div",
        { "data-shortcuts-tile": "", class: "flex h-full min-h-0 flex-col gap-2 overflow-hidden" },
        h(
          "p",
          { class: "text-xs text-muted-foreground" },
          counted(rows.length, strings.shortcutCountOne, strings.shortcutCount),
        ),
        list,
        left > 0
          ? h(
              "p",
              { "data-shortcuts-more": "", class: "text-xs text-muted-foreground" },
              fill(strings.shortcutMore, { n: String(left) }),
            )
          : null,
      );
      return { el };
    },
  );
};

/** The groups with their rows, in columns at least 22rem wide that share the card's width. */
function shortcutList(strings: ShellStrings): HTMLElement {
  const list = h("div", {
    "data-shortcuts-list": "",
    class: "grid grid-cols-[repeat(auto-fit,minmax(min(22rem,100%),1fr))] items-start gap-6",
  });
  for (const section of shortcutSections(strings)) {
    const rows = h("dl", {
      class: "flex flex-col gap-1.5 rounded-md border border-border bg-card p-4",
    });
    for (const row of section.rows) {
      rows.append(
        h(
          "div",
          {
            "data-shortcut": row.keymap ? "keymap" : "shell",
            class: "flex items-center justify-between gap-4 text-sm",
          },
          h("dt", { class: "min-w-0" }, row.label),
          h("dd", { class: "shrink-0" }, keysOf(row.keys)),
        ),
      );
    }
    list.append(
      h(
        "section",
        { "data-shortcut-group": section.group, "aria-label": section.label },
        h("h3", { class: "mb-2 text-sm font-semibold text-muted-foreground" }, section.label),
        rows,
      ),
    );
  }
  return list;
}

/**
 * Full view: the single-key shortcuts checkbox (absent without `ctx.singleKeys`), then every group
 * with its rows (up to a readable maximum width); labels wrap, chords stay on one line. A refused
 * switch shows the device's setting again.
 */
const shortcutsFull = (strings: ShellStrings): CardView<FullContext<ShortcutsData>> => ({
  mount(container, first) {
    let ctx = first;
    const box = h("input", { type: "checkbox", "data-single-keys": "", class: fieldCheckbox });
    box.addEventListener("change", () => {
      const singleKeys = ctx.singleKeys;
      if (!singleKeys) return;
      if (isRefusal(singleKeys.set(box.checked))) box.checked = singleKeys.on;
    });
    const label = h(
      "label",
      { class: "flex items-center gap-2 text-sm text-foreground" },
      box,
      strings.shortcutSingleKeys,
    );
    const root = h(
      "div",
      { class: "flex max-w-screen-2xl flex-col gap-6 pb-6" },
      shortcutList(strings),
    );
    const render = () => {
      const singleKeys = ctx.singleKeys;
      if (!singleKeys) {
        label.remove();
        return;
      }
      box.checked = singleKeys.on;
      if (label.parentElement !== root) root.prepend(label);
    };
    render();
    container.append(root);
    return {
      update(next) {
        ctx = next;
        render();
      },
      unmount: () => root.remove(),
    };
  },
});

/** The shortcuts views worded by `strings`, made once per strings object (the host picks them). */
export const shortcutsViews: WordedViews<ShortcutsData> = oncePerStrings((strings) => ({
  thumbnail: shortcutsThumbnail(strings),
  full: shortcutsFull(strings),
}));

/** The number of rows the card lists (the same on every platform); counted once. */
let rowCount: number | undefined;
function shortcutCount(): number {
  rowCount ??= shortcutSections(DEFAULT_SHELL_STRINGS, false).reduce(
    (n, section) => n + section.rows.length,
    0,
  );
  return rowCount;
}

/**
 * A singleton without children that stays where it is made (`canMoveOut` off) and is not copied;
 * its summary is the row count only ("N shortcuts"), with no facts.
 */
export const shortcutsType: CardTypeDef<ShortcutsData> = {
  type: SHORTCUTS_TYPE,
  label: DEFAULT_SHELL_STRINGS.shortcutsTitle,
  icon: { name: "keyboard" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is ShortcutsData =>
    isPlainObject(data) && Object.keys(data).length === 0,
  acceptsChildren: false,
  singleton: true,
  defaultCapabilities: { canMoveOut: false, canCopy: false },
  suggestTitle: () => DEFAULT_SHELL_STRINGS.shortcutsTitle,
  summarize: () => ({
    text: counted(
      shortcutCount(),
      DEFAULT_SHELL_STRINGS.shortcutCountOne,
      DEFAULT_SHELL_STRINGS.shortcutCount,
    ),
  }),
  views: shortcutsViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(shortcutsType, shortcutsViews);
