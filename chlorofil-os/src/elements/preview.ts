/**
 * A thumbnail's child previews besides the icon grid in the Web Components shell (decision 189):
 * the `list` and `table` frames and a row's content, the React shell's `CardPreview` in vanilla
 * DOM. The card element builds each row's Open button and wiring (`ChlorofilCard`).
 */
import type { CardNode, ChildPreview } from "@/core";
import { cn } from "@/lib/cn";
import {
  cardPreviewButton,
  cardPreviewCell,
  cardPreviewColumn,
  cardPreviewHead,
  cardPreviewIcon,
  cardPreviewList,
  cardPreviewMore,
  cardPreviewOpen,
  cardPreviewRow,
  cardPreviewRowButton,
  cardPreviewTable,
  cardPreviewTableRow,
  cardPreviewTitle,
  cardPreviewTitleCell,
} from "@/shell-common/classes";
import { localDateTime, type ShellStrings, shortWhen, typeNameOf } from "@/shell-common/strings";
import { h } from "@/shell-common/dom";

/**
 * A preview row's parts: its frame (drag source and drop target), the Open button, the tint's host.
 */
export interface PreviewRow {
  readonly frame: HTMLElement;
  readonly button: HTMLElement;
  readonly tint: HTMLElement;
  /** The type icon (a `list` row's), shown in `danger` as the trash's drop target. */
  readonly icon?: HTMLElement;
}

/**
 * One child's row in a `list` or `table` preview: `button` gets the label, refusal and wiring from
 * the card element. A list row: type icon (`icon`), title, summary badge (`badge`), Open mark
 * (`open`, given only with `chrome.openGlyph`, decision 208); a table row: the title cell's button
 * covering the row, the type label, the last change.
 */
export function previewRow(
  kind: Exclude<ChildPreview, "icons">,
  node: CardNode,
  strings: ShellStrings,
  parts: {
    readonly icon: Element;
    readonly open?: Element;
    readonly badge?: HTMLElement;
  },
): PreviewRow {
  if (kind === "list") {
    const icon = h("span", { class: cardPreviewIcon }, parts.icon);
    const button = h(
      "button",
      { type: "button", "data-chlorofil-card": node.id, class: cardPreviewButton },
      icon,
      h("span", { class: cardPreviewTitle }, node.title),
      ...(parts.badge ? [parts.badge] : []),
      ...(parts.open
        ? [
            h(
              "span",
              { "aria-hidden": "true", "data-icon-open": "", class: cardPreviewOpen },
              parts.open,
            ),
          ]
        : []),
    );
    const frame = h("div", { class: cardPreviewRow }, button);
    return { frame, button, tint: frame, icon };
  }
  const button = h(
    "button",
    { type: "button", "data-chlorofil-card": node.id, class: cardPreviewRowButton },
    node.title,
  );
  const title = h("td", { class: cardPreviewTitleCell }, button);
  const frame = h(
    "tr",
    { class: cardPreviewTableRow },
    title,
    h("td", { class: cardPreviewCell }, typeNameOf(strings, node.type)),
    h(
      "td",
      { class: cardPreviewCell, title: localDateTime(node.updatedAt) },
      shortWhen(node.updatedAt) || "—",
    ),
  );
  return { frame, button, tint: title };
}

/** The `list` or `table` preview of `rows` (frames), with the "+N more" line `more`. */
export function previewBody(
  kind: Exclude<ChildPreview, "icons">,
  rows: readonly HTMLElement[],
  more: string | null,
  strings: ShellStrings,
): HTMLElement {
  const moreLine = more ? [h("p", { class: cardPreviewMore }, more)] : [];
  if (kind === "list") {
    return h("div", { "data-child-preview": "list", class: cardPreviewList }, ...rows, ...moreLine);
  }
  const head = (text: string, width: string) =>
    h("th", { scope: "col", class: cn(cardPreviewHead, width) }, text);
  return h(
    "div",
    { "data-child-preview": "table", class: "flex min-h-0 flex-1 flex-col overflow-hidden" },
    h(
      "table",
      { class: cardPreviewTable },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          head(strings.previewTitle, cardPreviewColumn.title),
          head(strings.previewType, cardPreviewColumn.type),
          head(strings.previewChanged, cardPreviewColumn.changed),
        ),
      ),
      h("tbody", {}, ...rows),
    ),
    ...moreLine,
  );
}
