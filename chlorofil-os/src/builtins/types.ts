/**
 * Framework-free built-in card types (spec 02-card-types §4, decisions 177, 220): `containerType`
 * and `noteType`, the shared view-less definitions (shell-common/containerData.ts,
 * shell-common/noteData.ts) with vanilla DOM views on the view contract (spec 03-views §1), styled
 * with the shell's Tailwind utilities, mounted by all shells (the React built-ins and
 * `@chlorofil-os/elements` export these). The container's thumbnail holds the shell's child icons
 * and its full view the shell's layout of its children (`ctx.mountLayout`), with the empty state
 * and, at full size, its recommended actions; its Settings view picks the layout. The note's full
 * view is a textarea saved through `ctx.setData` on every input, with rich text's reference tokens
 * as inline tiles. Both types' views and the container's recommended actions take the shell's
 * wording (`registerWordedViews`, `registerWordedActions`); icons are inline (`BUILTIN_ICONS`).
 * `<chlorofil-workspace>` registers neither; a host registers them with `registerCardType`. The
 * views touch no DOM outside their container (spec 03-views §1 rule 8).
 */
import {
  CHILD_PREVIEWS,
  type CardTypeDef,
  type CardView,
  type Disposable,
  type FullContext,
  type IconRef,
  type LayoutSpec,
  ROOT_ID,
  type ThumbnailContext,
} from "@/core";
import { cn } from "@/lib/cn";
import { fieldSelect, focusRing, TABS_LAYOUT_HOST, tileLineClamp } from "@/shell-common/classes";
import { wordedContainerActions } from "@/shell-common/containerActions";
import { type ContainerData, containerDefinition } from "@/shell-common/containerData";
import { LAYOUT_CHOICES } from "@/shell-common/layouts";
import {
  NOTE_MAX_LENGTH,
  noteDefinition,
  type NoteData,
  plainText,
  type RichText,
  richText,
} from "@/shell-common/noteData";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import {
  registerWordedActions,
  registerWordedViews,
  type WordedViews,
} from "@/shell-common/wordedViews";
import { fitCount, tileHasRoom, tileLinesStyleOf } from "@/shell-common/tiles";
import { h, iconElement } from "@/shell-common/dom";

/** A thumbnail line of note text (`leading-5`). */
const NOTE_LINE = 20;
import { BUILTIN_ICONS } from "./icons";
import { layoutSettings } from "./layoutSettings";

/**
 * The empty state (DS §3.8): the icon in a muted circle (not with `circle` false, a short
 * tile) and italic copy; at full size the shell's recommended actions follow 16px below.
 */
function emptyState(icon: IconRef, text: string, compact: boolean, circle = true): HTMLElement {
  return h(
    "div",
    {
      class: cn(
        "flex flex-1 flex-col items-center justify-center text-center",
        compact ? "h-full gap-2 p-2" : "gap-4 px-6 pb-4 pt-6",
      ),
    },
    circle
      ? h(
          "div",
          {
            class:
              "flex h-12 w-12 items-center justify-center rounded-full border border-muted-foreground bg-muted text-muted-foreground dark:border-transparent",
          },
          iconElement(icon, undefined, 24),
        )
      : null,
    h("p", { class: "max-w-prose text-sm italic text-muted-foreground" }, text),
  );
}

/** Whether a thumbnail has room for more than its icons or copy (`tileHasRoom`). */
function roomy(ctx: ThumbnailContext): boolean {
  return tileHasRoom(ctx.tile);
}

/**
 * A view whose content is drawn again only when `keyOf` of the context changes: `draw` fills a
 * fresh wrapper and returns what to dispose; `refresh` updates it in place otherwise.
 */
function keyedView<C>(
  keyOf: (ctx: C) => string,
  draw: (wrap: HTMLElement, ctx: C) => Disposable | undefined,
  refresh?: (wrap: HTMLElement, ctx: C) => void,
  wrapClass = "flex min-h-0 flex-1 flex-col",
): CardView<C> {
  return {
    mount(container, ctx) {
      let key = keyOf(ctx);
      let wrap = h("div", { class: wrapClass });
      let drawn = draw(wrap, ctx);
      container.append(wrap);
      return {
        update(next) {
          const nextKey = keyOf(next);
          if (nextKey === key) {
            refresh?.(wrap, next);
            return;
          }
          key = nextKey;
          drawn?.unmount();
          const fresh = h("div", { class: wrapClass });
          drawn = draw(fresh, next);
          wrap.replaceWith(fresh);
          wrap = fresh;
        },
        unmount() {
          drawn?.unmount();
          wrap.remove();
        },
      };
    },
  };
}

/**
 * Thumbnail body: the shell's child icons (as many as fit `ctx.tile`), then the rollup line ("3
 * cards"), or the compact empty state. A short tile (a 1×1) drops the line and the empty state's
 * circle.
 */
const containerThumbnail = (strings: ShellStrings) =>
  keyedView<ThumbnailContext>(
    (ctx) => `${ctx.meta.childCount > 0}:${roomy(ctx)}`,
    (wrap, ctx) => {
      if (ctx.meta.childCount === 0) {
        wrap.append(emptyState(BUILTIN_ICONS.folder, strings.containerEmpty, true, roomy(ctx)));
        return undefined;
      }
      const icons = h("div", { class: "flex min-h-0 flex-1 flex-col overflow-hidden" });
      const line = roomy(ctx)
        ? h(
            "p",
            {
              class: "shrink-0 truncate text-xs text-muted-foreground",
              "data-container-summary": "",
            },
            ctx.summary.text ?? "",
          )
        : null;
      wrap.append(
        h("div", { class: "flex h-full min-h-0 flex-col gap-2 overflow-hidden" }, icons, line),
      );
      return ctx.mountChildIcons(icons);
    },
    (wrap, ctx) => {
      const line = wrap.querySelector("[data-container-summary]");
      if (line) line.textContent = ctx.summary.text ?? "";
    },
    "h-full min-h-0",
  );

/**
 * The layout spec of the container's full view (decision 154): its data's layout, grid by default.
 */
function layoutOf(data: ContainerData): LayoutSpec {
  const options = data.layoutOptions;
  return { source: "children", layout: data.layout ?? "grid", ...(options ? { options } : {}) };
}

/**
 * What remounts the container's layout: its spec, without a `tabs` layout's `active` (spec 03-views
 * §3.1) or a `canvas` layout's `positions` (decision 256), which their renderers read from the card
 * itself, so activating a tab or moving a tile keeps the layout and the focus in it.
 */
function layoutKey(data: ContainerData): string {
  const spec = layoutOf(data);
  if (spec.layout !== "tabs" && spec.layout !== "canvas") return JSON.stringify(spec);
  const { active: _active, positions: _positions, ...options } = spec.options ?? {};
  const { options: _options, ...bare } = spec;
  return JSON.stringify(Object.keys(options).length > 0 ? { ...bare, options } : bare);
}

/**
 * Full view: the shell's layout of the children (spec 03-views §3), or the empty state (the root's
 * own copy) under which the shell renders the recommended actions.
 */
const containerFull = (strings: ShellStrings) =>
  keyedView<FullContext<ContainerData>>(
    (ctx) => (ctx.meta.childCount > 0 ? layoutKey(ctx.data) : ""),
    (wrap, ctx) => {
      if (ctx.meta.childCount === 0) {
        const root = ctx.id === ROOT_ID;
        wrap.append(
          emptyState(
            root ? BUILTIN_ICONS.layoutGrid : BUILTIN_ICONS.folder,
            root ? strings.workspaceEmpty : strings.containerEmpty,
            false,
          ),
        );
        return undefined;
      }
      const spec = layoutOf(ctx.data);
      const el = spec.layout === "tabs" ? h("div", { class: TABS_LAYOUT_HOST }) : h("div");
      wrap.append(el);
      return ctx.mountLayout(el, spec);
    },
  );

/**
 * Settings view (spec 05-shell §4.4, decisions 172, 202): the layout picker, not for a viewer. The
 * layout and its settings (`layoutSettings`: the sources a board, calendar or timeline reads, the
 * drop action, a board's lanes, a table's columns); then the thumbnail's "Tile preview" (decision
 * 189: Icons, the default, removes `preview`). Each change is one `ctx.setData`.
 */
const containerSettings = (strings: ShellStrings): CardView<FullContext<ContainerData>> => ({
  mount(container, first) {
    let ctx = first;
    const root = h("div", { "data-layout-picker": "", class: "flex flex-wrap items-end gap-3" });
    const select = h("select", { class: fieldSelect });
    for (const name of LAYOUT_CHOICES) {
      select.append(h("option", { value: name }, strings.layoutNames[name]));
    }
    select.addEventListener("change", () => {
      const next = LAYOUT_CHOICES.find((l) => l === select.value) ?? "grid";
      ctx.setData((prev) => ({ ...prev, layout: next }));
    });
    const fields = h("div", { class: "contents" });
    const preview = h("select", { class: fieldSelect });
    for (const name of CHILD_PREVIEWS) {
      preview.append(h("option", { value: name }, strings.previewNames[name]));
    }
    preview.addEventListener("change", () => {
      const next = CHILD_PREVIEWS.find((name) => name === preview.value) ?? "icons";
      ctx.setData((prev) => {
        const { preview: _old, ...rest } = prev;
        return next === "icons" ? rest : { ...rest, preview: next };
      });
    });
    root.append(
      h(
        "label",
        { class: "flex flex-col gap-1 text-xs font-medium text-foreground" },
        strings.layoutLabel,
        select,
      ),
      fields,
      h(
        "label",
        {
          "data-preview-picker": "",
          class: "flex flex-col gap-1 text-xs font-medium text-foreground",
        },
        strings.previewLabel,
        preview,
      ),
    );
    const settings = layoutSettings(fields, strings);
    const render = () => {
      root.classList.toggle("hidden", ctx.readOnly);
      select.value = ctx.data.layout ?? "grid";
      preview.value = ctx.data.preview ?? "icons";
      settings.render(ctx);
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

const containersByStrings = new WeakMap<ShellStrings, ReturnType<WordedViews<ContainerData>>>();

/** The container views worded by `strings`, made once per strings object (the shell picks them). */
export const containerViews: WordedViews<ContainerData> = (strings) => {
  let views = containersByStrings.get(strings);
  if (!views) {
    views = {
      thumbnail: containerThumbnail(strings),
      full: containerFull(strings),
      settings: containerSettings(strings),
    };
    containersByStrings.set(strings, views);
  }
  return views;
};

/** The built-in `container` with vanilla DOM views (decision 177). */
export const containerType: CardTypeDef<ContainerData> = {
  ...containerDefinition,
  views: containerViews(DEFAULT_SHELL_STRINGS),
};

/** The note thumbnail: the summary (the first 140 characters), or the empty note's wording. */
function noteThumbnail(strings: ShellStrings): CardView<ThumbnailContext> {
  const linesOf = (ctx: ThumbnailContext) =>
    ctx.tile ? fitCount(ctx.tile.height, NOTE_LINE) : undefined;
  return keyedView<ThumbnailContext>(
    (ctx) => `${linesOf(ctx) ?? ""}:${ctx.summary.text ?? ""}`,
    (wrap, ctx) => {
      const text = ctx.summary.text ?? "";
      const lines = linesOf(ctx);
      const p = text
        ? h(
            "p",
            {
              "data-note-lines": lines,
              class: cn(
                "overflow-hidden whitespace-pre-wrap break-words text-sm leading-5 text-card-foreground",
                lines === undefined ? "h-full" : tileLineClamp,
              ),
            },
            text,
          )
        : h("p", { class: "text-sm italic text-muted-foreground" }, strings.noteEmpty);
      if (text && lines !== undefined) {
        for (const [name, value] of Object.entries(tileLinesStyleOf(lines))) {
          p.style.setProperty(name, value);
        }
      }
      wrap.append(p);
      return undefined;
    },
    undefined,
    "h-full min-h-0",
  );
}

/**
 * The rich text's preview (spec 03-views §1.6, decision 168): text runs, and each reference token a
 * frame `ctx.renderTile` fills with the target's live icon and title.
 */
function richPreview(ctx: FullContext<NoteData>, text: RichText): Disposable & { el: HTMLElement } {
  const tiles: Disposable[] = [];
  const el = h("p", {
    "data-note-rich": "",
    class: "mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-card-foreground",
  });
  for (const part of text) {
    if (typeof part === "string") {
      el.append(h("span", {}, part));
      continue;
    }
    const frame = h("span", { "data-ref-token": part.ref, class: "inline" });
    el.append(frame);
    tiles.push(ctx.renderTile(frame, part.ref));
  }
  return {
    el,
    unmount: () => {
      for (const tile of tiles) tile.unmount();
      el.remove();
    },
  };
}

/**
 * The note's full view: a textarea saving every input through `ctx.setData` (plan decision 71),
 * tokens written `[[<card id>]]`. While it has focus the typed text wins; otherwise a new
 * `ctx.data` replaces what is shown. Read-only on a card the caller may only view. Escape in the
 * textarea leaves it for the view's wrapper, consumed, so the next Escape reaches the shell.
 */
function noteFull(strings: ShellStrings): CardView<FullContext<NoteData>> {
  return {
    mount(container, first) {
      let ctx = first;
      const wrap = h("div", {
        tabindex: -1,
        class:
          "flex min-h-0 flex-1 flex-col rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      });
      const area = h("textarea", {
        "aria-label": strings.noteText,
        maxlength: NOTE_MAX_LENGTH,
        placeholder: strings.notePlaceholder,
        class: cn(
          "min-h-64 w-full flex-1 resize-none rounded-lg border border-border bg-card p-4 text-sm leading-6 text-card-foreground caret-primary shadow-sm placeholder:text-muted-foreground",
          focusRing,
        ),
      });
      area.value = plainText(ctx.data.text);
      area.addEventListener("input", () => {
        ctx.setData({ text: richText(area.value) });
      });
      area.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        wrap.focus();
      });
      wrap.append(area);
      let preview: (Disposable & { el: HTMLElement }) | undefined;
      let shownText: NoteData["text"] | undefined;
      const render = () => {
        area.readOnly = ctx.readOnly;
        const incoming = plainText(ctx.data.text);
        if (!area.matches(":focus") && area.value !== incoming) area.value = incoming;
        if (ctx.data.text === shownText) return;
        shownText = ctx.data.text;
        preview?.unmount();
        preview = undefined;
        if (typeof ctx.data.text !== "string") {
          preview = richPreview(ctx, ctx.data.text);
          wrap.append(preview.el);
        }
      };
      render();
      container.append(wrap);
      return {
        update(next) {
          ctx = next;
          render();
        },
        unmount() {
          preview?.unmount();
          wrap.remove();
        },
      };
    },
  };
}

const notesByStrings = new WeakMap<ShellStrings, ReturnType<WordedViews<NoteData>>>();

/** The note views worded by `strings`, made once per strings object (the shell picks them). */
const noteViews: WordedViews<NoteData> = (strings) => {
  let views = notesByStrings.get(strings);
  if (!views) {
    views = { thumbnail: noteThumbnail(strings), full: noteFull(strings) };
    notesByStrings.set(strings, views);
  }
  return views;
};

/** The built-in `note` with vanilla DOM views (decision 177). */
export const noteType: CardTypeDef<NoteData> = {
  ...noteDefinition,
  views: noteViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(noteType, noteViews);
registerWordedViews(containerType, containerViews);
registerWordedActions(containerType, wordedContainerActions);
