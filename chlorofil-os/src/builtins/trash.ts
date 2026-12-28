/**
 * The built-in `trash` type (spec 02-card-types §4, 05-shell §4.6) and the archive section of an
 * archive owner (any type with `archive: true`, 05-shell §4.7), with DOM views for every shell. Every
 * change is a bin tool on `ctx.bin` or the type's `setRetention` action. Core keeps the trash's rules
 * for any card of this type.
 */
import {
  type BinContext,
  type BinItem,
  cardAction,
  type CardTypeDef,
  type CardView,
  DEFAULT_RETENTION_DAYS,
  type FullContext,
  IDEMPOTENT,
  type LayoutSpec,
  isRefusal,
  isRetention,
  isTrashData,
  MAX_RETENTION_DAYS,
  type Refusal,
  type ThumbnailContext,
  TRASH_TYPE,
  type TrashData,
  type Disposable,
} from "@/core";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing } from "@/shell-common/classes";
import { confirmDialog, dialogId, type Modal, textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";
import {
  type ConfirmWording,
  counted,
  DEFAULT_SHELL_STRINGS,
  deletePermanentlyMessage,
  emptyTrashConfirm,
  fill,
  localDate,
  refusalText,
  type ShellStrings,
} from "@/shell-common/strings";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import { binList, type BinList } from "./binList";
import { drawnView, iconEmptyState, oncePerStrings } from "./drawn";
import { ownViewPicker } from "./layoutSettings";

/** lucide `trash-2` (ISC licence), inline as the other built-in icons. */
const TRASH_ICON = {
  svg: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
};

/** The earliest removal date among `items`, as an ISO time; "" when none has one. */
function nextPurge(items: readonly BinItem[]): string {
  return items.reduce(
    (min, item) => (item.purgeAt && (!min || item.purgeAt < min) ? item.purgeAt : min),
    "",
  );
}

/** The live error line under a bin's header (`report` sets it). */
function errorLine(): HTMLParagraphElement {
  return h("p", { "aria-live": "polite", class: "text-sm text-destructive empty:hidden" });
}

/** Writes the refusal's text into `line`, or clears it on success. */
function report(line: HTMLElement, strings: ShellStrings, outcome: true | Refusal): void {
  line.textContent = isRefusal(outcome) ? refusalText(strings, outcome) : "";
}

/**
 * Restore and the confirmed permanent deletes of the bin shown in `host`: each runs on `bin()` and
 * writes a refusal into `line`; `close` takes an open confirmation down.
 */
function binActions(
  host: HTMLElement,
  strings: ShellStrings,
  line: HTMLElement,
  bin: () => BinContext | undefined,
) {
  let modal: Modal | undefined;
  const run = (step: (bin: BinContext) => true | Refusal) => {
    const now = bin();
    if (now) report(line, strings, step(now));
  };
  const close = () => modal?.close();
  const ask = (wording: ConfirmWording, step: (bin: BinContext) => true | Refusal) => {
    close();
    modal = confirmDialog(host, wording, {
      cancelLabel: strings.cancel,
      destructive: true,
      name: "bin-confirm",
      onConfirm: () => run(step),
    });
  };
  return {
    ask,
    close,
    onRestore: (item: BinItem) => run((now) => now.restore(item.id)),
    onDelete: (item: BinItem) =>
      ask(
        {
          title: strings.deletePermanentlyTitle,
          message: deletePermanentlyMessage(strings, { ...item, links: item.refs }),
          confirmLabel: strings.deletePermanently,
        },
        (now) => now.remove(item.id),
      ),
  };
}

/** Tile body: "N items" and "Next removal <date>", or "The trash is empty." */
const trashThumbnail = (strings: ShellStrings): CardView<ThumbnailContext> => {
  const next = (ctx: ThumbnailContext) => localDate(nextPurge(ctx.bin?.items ?? []));
  return drawnView(
    (ctx) => `${ctx.bin?.items.length ?? 0}:${next(ctx)}`,
    (ctx) => {
      const count = ctx.bin?.items.length ?? 0;
      if (count === 0) {
        const copy = h("p", { class: "text-sm italic text-muted-foreground" }, strings.trashEmpty);
        return { el: iconEmptyState(TRASH_ICON, copy, true) };
      }
      const date = next(ctx);
      return {
        el: h(
          "div",
          { class: "flex h-full min-h-0 flex-col gap-1 overflow-hidden" },
          h(
            "p",
            { class: "text-sm text-card-foreground" },
            counted(count, strings.trashItemsOne, strings.trashItems),
          ),
          date
            ? h(
                "p",
                { class: "truncate text-xs text-muted-foreground" },
                fill(strings.trashNextPurge, { date }),
              )
            : null,
        ),
      };
    },
  );
};

/**
 * The retention as a number input (1–365): commits on blur or Enter through `setRetention`; a
 * value out of range shows `retentionRange`, any other refusal its own text, and neither is saved.
 * A change of the stored value (from here or elsewhere) resets the field.
 */
function retentionField(
  strings: ShellStrings,
  first: FullContext<TrashData>,
): { readonly element: HTMLElement; readonly update: (ctx: FullContext<TrashData>) => void } {
  let ctx = first;
  let days = ctx.data.retentionDays;
  const errorId = dialogId("retention-error");
  const input = h("input", {
    type: "number",
    min: 1,
    max: 365,
    inputmode: "numeric",
    class: cn(fieldInput, "w-20"),
  });
  input.value = String(days);
  const error = h("p", { id: errorId, class: "text-xs text-destructive" });
  const setError = (text: string) => {
    error.textContent = text;
    if (text) {
      if (!error.parentNode) element.append(error);
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", errorId);
    } else {
      error.remove();
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
    }
  };
  const commit = () => {
    const n = Number(input.value);
    if (!isRetention(n)) {
      setError(strings.retentionRange);
      return;
    }
    const outcome = n === days ? true : ctx.callAction("setRetention", { days: n });
    setError(isRefusal(outcome) ? refusalText(strings, outcome) : "");
  };
  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") commit();
  });
  const element = h(
    "div",
    { class: "flex flex-col gap-1" },
    h(
      "label",
      { class: "flex flex-wrap items-center gap-2 text-sm text-foreground" },
      h("span", {}, strings.retentionLabel),
      h(
        "span",
        { class: "inline-flex items-center gap-2" },
        input,
        h("span", {}, strings.retentionUnit),
      ),
    ),
  );
  return {
    element,
    update(next) {
      ctx = next;
      if (next.data.retentionDays === days) return;
      days = next.data.retentionDays;
      input.value = String(days);
      setError("");
    },
  };
}

/** The layout spec of the trash's laid-out full view (decision 188). */
function layoutOf(data: TrashData): LayoutSpec {
  return {
    source: "children",
    layout: data.layout ?? "list",
    ...(data.layoutOptions ? { options: data.layoutOptions } : {}),
  };
}

/**
 * Full view: the retention and Empty trash, then the items newest first, each with Restore and
 * Delete permanently (Delete on a focused row too), or the empty state. The highlighted item (a
 * focus on it was redirected here) has the `muted` background and takes focus once. With a
 * `layout` the items are the shell's layout of them instead (spec 03-views §3, decision 188):
 * Restore and Delete permanently are then on each card's menu (spec 05-shell §3).
 */
const trashFull = (strings: ShellStrings): CardView<FullContext<TrashData>> => ({
  mount(container, first) {
    let ctx = first;
    const root = h("div", { class: "flex flex-col gap-4" });
    const retention = retentionField(strings, ctx);
    const empty = textButton(strings.emptyTrash, "destructive");
    const error = errorLine();
    root.append(
      h(
        "div",
        { class: "flex flex-wrap items-start justify-between gap-4" },
        retention.element,
        empty,
      ),
      error,
    );
    const actions = binActions(root, strings, error, () => ctx.bin);
    empty.addEventListener("click", () => {
      const items = ctx.bin?.items ?? [];
      const links = items.reduce((sum, item) => sum + item.refs, 0);
      actions.ask(emptyTrashConfirm(strings, items.length, links), (bin) => bin.empty?.() ?? true);
    });
    const listProps = () => ({
      items: ctx.bin?.items ?? [],
      strings,
      highlight: ctx.bin?.highlight,
      archive: false,
      mountIcon: ctx.mountIcon,
      onRestore: actions.onRestore,
      onDelete: actions.onDelete,
    });
    let key = "";
    let body: HTMLElement | undefined;
    let layout: Disposable | undefined;
    let list: BinList | undefined;
    const render = () => {
      const items = ctx.bin?.items ?? [];
      const laidOut = !!ctx.data.layout && items.length > 0;
      empty.disabled = items.length === 0;
      retention.update(ctx);
      const nextKey =
        items.length === 0
          ? `empty:${ctx.data.retentionDays}`
          : laidOut
            ? `layout:${JSON.stringify(layoutOf(ctx.data))}`
            : "list";
      if (nextKey === key) {
        list?.update(listProps());
        return;
      }
      key = nextKey;
      layout?.unmount();
      list?.unmount();
      body?.remove();
      layout = list = undefined;
      if (items.length === 0) {
        body = iconEmptyState(
          TRASH_ICON,
          h(
            "p",
            { class: "max-w-prose text-sm italic text-muted-foreground" },
            strings.trashEmpty,
            h("br"),
            counted(ctx.data.retentionDays, strings.trashEmptyBodyOne, strings.trashEmptyBody),
          ),
          false,
        );
        error.after(body);
      } else if (laidOut) {
        body = h("div", { "data-trash-layout": ctx.data.layout });
        error.after(body);
        layout = ctx.mountLayout(body, layoutOf(ctx.data));
      } else {
        list = binList(listProps(), (el) => error.after(el));
        body = list.element;
      }
    };
    container.append(root);
    render();
    return {
      update(next) {
        ctx = next;
        render();
      },
      unmount() {
        actions.close();
        layout?.unmount();
        list?.unmount();
        root.remove();
      },
    };
  },
});

/**
 * Settings view (spec 05-shell §4.4): the layout picker of the trash's full view (decision 188),
 * its own list of items ("Items") first and chosen while no layout is set; not for a viewer.
 */
const trashSettings = (strings: ShellStrings): CardView<FullContext<TrashData>> => ({
  mount(container, first) {
    const picker = ownViewPicker<TrashData>(strings, strings.trashLayoutItems);
    const render = (ctx: FullContext<TrashData>) => {
      if (ctx.readOnly) {
        picker.element.remove();
        return;
      }
      picker.render(ctx);
      if (!picker.element.parentNode) container.append(picker.element);
    };
    render(first);
    return { update: render, unmount: () => picker.element.remove() };
  },
});

/** A mounted archive section (`mountArchiveList`). */
export interface ArchiveSection {
  readonly update: (ctx: FullContext) => void;
  readonly unmount: () => void;
}

/**
 * An archive owner's archive (spec 05-shell §4.7, 03-views §1 `ctx.bin`, DS §3.14) for its type's
 * full view, appended to `container`: a collapsible section "Archive" with the count, open while
 * an item is highlighted; the items newest first with Restore (to their origin) and Delete
 * permanently (confirmed first, `onDelete` runs), or the empty text. Shows nothing on a card
 * without a bin.
 */
export function mountArchiveList(
  container: HTMLElement,
  first: FullContext,
  strings: ShellStrings = DEFAULT_SHELL_STRINGS,
): ArchiveSection {
  let ctx = first;
  const summary = h("summary", {
    class: cn("cursor-pointer text-sm font-semibold text-foreground", focusRing),
  });
  const error = errorLine();
  const details = h(
    "details",
    { "data-archive-list": "", class: "flex flex-col gap-2" },
    summary,
    error,
  );
  const none = h("p", { class: "text-sm italic text-muted-foreground" }, strings.archiveEmpty);
  const actions = binActions(details, strings, error, () => ctx.bin);
  let list: BinList | undefined;
  let open: boolean | undefined;
  const listProps = (bin: BinContext) => ({
    items: bin.items,
    strings,
    highlight: bin.highlight,
    archive: true,
    mountIcon: ctx.mountIcon,
    onRestore: actions.onRestore,
    onDelete: actions.onDelete,
  });
  const render = () => {
    const bin = ctx.bin;
    if (!bin) {
      details.remove();
      return;
    }
    if (!details.parentNode) container.append(details);
    const shouldOpen = bin.highlight !== undefined;
    if (shouldOpen !== open) {
      open = shouldOpen;
      details.open = shouldOpen;
    }
    summary.textContent = `${strings.archiveLabel} (${bin.items.length})`;
    if (bin.items.length === 0) {
      list?.unmount();
      list = undefined;
      if (!none.parentNode) details.append(none);
      return;
    }
    none.remove();
    if (list) list.update(listProps(bin));
    else {
      list = binList(listProps(bin), (el) => details.append(el));
    }
  };
  render();
  return {
    update(next) {
      ctx = next;
      render();
    },
    unmount() {
      actions.close();
      list?.unmount();
      details.remove();
    },
  };
}

const trashViews: WordedViews<TrashData> = oncePerStrings((strings) => ({
  thumbnail: trashThumbnail(strings),
  full: trashFull(strings),
  settings: trashSettings(strings),
}));

/**
 * Data `{ retentionDays, layout?, layoutOptions? }` (retention 1–365, default 30; the layout of its
 * full view, chosen in its Settings view, decision 188). Its children are the trashed items, which
 * core adds and removes only through the trash tools, so Add is `never`. Its summary counts the
 * items and carries no facts, so trashed cards leave every rollup. `setRetention` (spec
 * 07-commands §5) sets the retention.
 */
export const trashType: CardTypeDef<TrashData> = {
  type: TRASH_TYPE,
  label: "Trash",
  icon: { name: "trash-2" },
  defaultData: () => ({ retentionDays: DEFAULT_RETENTION_DAYS }),
  isValid: isTrashData,
  acceptsChildren: "any",
  suggestTitle: () => "Trash",
  summarize: (_data, children) => ({
    text: children.length === 1 ? "1 item" : `${children.length} items`,
  }),
  controls: { add: "never" },
  actions: {
    setRetention: cardAction({
      title: "Set trash retention",
      description: "Sets how many days (1–365) deleted cards stay in the trash before purge.",
      inputSchema: {
        type: "object",
        properties: { days: { type: "integer", minimum: 1, maximum: MAX_RETENTION_DAYS } },
        required: ["days"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      run: (data: TrashData, { days }) => ({
        data: days === data.retentionDays ? data : { ...data, retentionDays: days },
        result: { retentionDays: days },
      }),
    }),
  },
  views: trashViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(trashType, trashViews);
