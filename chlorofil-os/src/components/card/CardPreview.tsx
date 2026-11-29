/**
 * A thumbnail's child previews besides the icon grid (decision 189): `list` rows and a `table`.
 * Each row is a child's Open button with the icon's behaviour (`useChildOpener`): the same
 * accessible name, refusal tooltip, card-menu entry points, drag source and drop target.
 */
import { Maximize2 } from "lucide-react";
import type { CardNode } from "@/core";
import { SummaryBadge } from "@/components/ui";
import type { CardActions } from "@/components/cardActions";
import { typeIconFor } from "@/components/typeIcon";
import {
  cardPreviewButton,
  dangerIcon,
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
import { cn } from "@/lib/cn";
import { iconTooltip, localDateTime, shortWhen, typeNameOf } from "@/shell-common/strings";
import { TrashDropOverlay } from "./TrashDropOverlay";
import { useChildOpener } from "./useChildOpener";

/** The `list` preview: one row per shown child, then "+N more". */
export function PreviewList({
  rows,
  more,
  actions,
}: {
  rows: readonly { node: CardNode; number: string }[];
  more: string | null;
  actions: CardActions;
}) {
  return (
    <div data-child-preview="list" className={cardPreviewList}>
      {rows.map(({ node, number }) => (
        <ListRow key={node.id} node={node} number={number} actions={actions} />
      ))}
      {more ? <p className={cardPreviewMore}>{more}</p> : null}
    </div>
  );
}

/**
 * A `list` row: type icon, title, summary badge and, with `chrome.openGlyph` (decision 208), the
 * Open mark, all one Open button.
 */
function ListRow({
  node,
  number,
  actions,
}: {
  node: CardNode;
  number: string;
  actions: CardActions;
}) {
  const Icon = typeIconFor(node);
  const o = useChildOpener(node, number, actions, "y");
  const { open } = actions.config.strings;
  const { openGlyph } = actions.config.chrome;
  return (
    <div {...o.frame} className={cn(cardPreviewRow, o.frameState)}>
      {o.trashing ? <TrashDropOverlay label={actions.config.strings.dropToTrash} /> : null}
      <button
        type="button"
        data-chlorofil-card={node.id}
        aria-label={o.label}
        aria-disabled={o.openWhy !== null ? "true" : undefined}
        title={o.openWhy ?? iconTooltip(o.shown, node.title)}
        aria-description={o.openWhy ?? undefined}
        {...o.menuTriggers}
        onClick={o.onClick}
        className={cardPreviewButton}
      >
        <span className={cn(cardPreviewIcon, o.trashing && dangerIcon)}>
          <Icon size={16} />
        </span>
        <span className={cardPreviewTitle}>{node.title}</span>
        <SummaryBadge summary={o.summary} />
        {openGlyph ? (
          <span aria-hidden="true" data-icon-open="" title={open} className={cardPreviewOpen}>
            <Maximize2 size={12} />
          </span>
        ) : null}
      </button>
    </div>
  );
}

/**
 * The `table` preview: the header row (Title, Type, Changed), one row per shown child, then "+N
 * more".
 */
export function PreviewTable({
  rows,
  more,
  actions,
}: {
  rows: readonly { node: CardNode; number: string }[];
  more: string | null;
  actions: CardActions;
}) {
  const { strings } = actions.config;
  return (
    <div data-child-preview="table" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <table className={cardPreviewTable}>
        <thead>
          <tr>
            <th scope="col" className={cn(cardPreviewHead, cardPreviewColumn.title)}>
              {strings.previewTitle}
            </th>
            <th scope="col" className={cn(cardPreviewHead, cardPreviewColumn.type)}>
              {strings.previewType}
            </th>
            <th scope="col" className={cn(cardPreviewHead, cardPreviewColumn.changed)}>
              {strings.previewChanged}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ node, number }) => (
            <TableRow key={node.id} node={node} number={number} actions={actions} />
          ))}
        </tbody>
      </table>
      {more ? <p className={cardPreviewMore}>{more}</p> : null}
    </div>
  );
}

/** A `table` row: the title cell's Open button covers the row; type label and last change. */
function TableRow({
  node,
  number,
  actions,
}: {
  node: CardNode;
  number: string;
  actions: CardActions;
}) {
  const o = useChildOpener(node, number, actions, "y");
  return (
    <tr {...o.frame} className={cn(cardPreviewTableRow, o.frameState)}>
      <td className={cardPreviewTitleCell}>
        {o.trashing ? <TrashDropOverlay label={actions.config.strings.dropToTrash} /> : null}
        <button
          type="button"
          data-chlorofil-card={node.id}
          aria-label={o.label}
          aria-disabled={o.openWhy !== null ? "true" : undefined}
          title={o.openWhy ?? iconTooltip(o.shown, node.title)}
          aria-description={o.openWhy ?? undefined}
          {...o.menuTriggers}
          onClick={o.onClick}
          className={cardPreviewRowButton}
        >
          {node.title}
        </button>
      </td>
      <td className={cardPreviewCell}>{typeNameOf(actions.config.strings, node.type)}</td>
      <td className={cardPreviewCell} title={localDateTime(node.updatedAt)}>
        {shortWhen(node.updatedAt) || "—"}
      </td>
    </tr>
  );
}
