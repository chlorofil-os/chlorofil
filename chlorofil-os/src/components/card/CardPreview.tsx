/**
 * A thumbnail's `list` and `table` child previews. Each row is a child's Open button that behaves
 * as its icon would.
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
import { localDateTime, shortWhen, typeNameOf } from "@/shell-common/strings";
import { TrashDropOverlay } from "./TrashDropOverlay";
import { useChildOpener } from "./useChildOpener";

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
      <button {...o.button} className={cardPreviewButton}>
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

/** The title cell's Open button covers the row. */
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
        <button {...o.button} className={cardPreviewRowButton}>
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
