/**
 * The built-in `shortcuts` type (spec 02-card-types §4, 05-shell §6.2): the keyboard shortcut list
 * as a system card, opened by the workspace menu's "Keyboard shortcuts", `?` and Ctrl/Cmd+/. Its
 * views read the shell's shortcut rows (`shortcutSections`, the single source) and the device's
 * single-key switch (`ctx.singleKeys`, WCAG 2.1.4), not its data.
 */
import {
  type CardView,
  type FullContext,
  isRefusal,
  SHORTCUTS_TYPE,
  type ThumbnailContext,
} from "@/core";
import { fieldCheckbox, keyCap } from "@/shell-common/classes";
import { h } from "@/shell-common/dom";
import { type ShortcutRow, shortcutSections } from "@/shell-common/shortcuts";
import { counted, DEFAULT_SHELL_STRINGS, fill, type ShellStrings } from "@/shell-common/strings";
import { fitCount } from "@/shell-common/tiles";
import type { WordedViews } from "@/shell-common/wordedViews";
import { drawnView, type NoData, oncePerStrings, systemCard } from "./drawn";

/**
 * How many rows the tile lists without a `ctx.tile`: what fills a 288×320 tile under the count
 * line.
 */
const TILE_ROWS = 8;

/** Px heights: the tile's count and "+N more" lines with their gaps, a row and its gap. */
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
 * A row's chords as separate key caps, with a muted slash between them, so "Ctrl+/" and "?" do not
 * read as one cap.
 */
function keysOf(keys: string): HTMLElement {
  const el = h("span", { class: "flex shrink-0 items-center gap-1" });
  keys.split(" / ").forEach((chord, i) => {
    if (i > 0) el.append(h("span", { class: "text-xs text-muted-foreground" }, "/"));
    el.append(h("kbd", { class: keyCap }, chord));
  });
  return el;
}

/** As many rows with distinct chords as the tile's height holds, then "+N more". */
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

/** In columns at least 22rem wide that share the card's width. */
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
 * Full view: the single-key shortcuts checkbox (absent without `ctx.singleKeys`), then every group.
 * A refused switch shows the device's setting again.
 */
const shortcutsFull = (strings: ShellStrings): CardView<FullContext<NoData>> => ({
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

const shortcutsViews: WordedViews<NoData> = oncePerStrings((strings) => ({
  thumbnail: shortcutsThumbnail(strings),
  full: shortcutsFull(strings),
}));

/** The same on every platform; counted once. */
let rowCount: number | undefined;
function shortcutCount(): number {
  rowCount ??= shortcutSections(DEFAULT_SHELL_STRINGS, false).reduce(
    (n, section) => n + section.rows.length,
    0,
  );
  return rowCount;
}

export const shortcutsType = systemCard(
  { type: SHORTCUTS_TYPE, label: DEFAULT_SHELL_STRINGS.shortcutsTitle, icon: { name: "keyboard" } },
  shortcutsViews,
  () => ({
    text: counted(
      shortcutCount(),
      DEFAULT_SHELL_STRINGS.shortcutCountOne,
      DEFAULT_SHELL_STRINGS.shortcutCount,
    ),
  }),
);
