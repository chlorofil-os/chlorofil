import { memo } from "react";
import { selectReadOnly } from "@/core";
import { useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { CardMenuButton } from "@/components/card/CardToolbar";
import { CardViewHost } from "@/components/host/CardViewHost";
import { typeIconFor } from "@/components/typeIcon";
import { SummaryBadge } from "@/components/ui";
import { useContextMenuTriggers } from "@/components/useLongPress";
import { binDetails } from "@/shell-common/binFacts";
import { layoutRow, layoutRows, layoutRowTitle } from "@/shell-common/classes";
import type { LayoutItem } from "@/shell-common/layouts";
import type { LayoutSelection } from "./selection";

/**
 * `list` rows and leaf rows (spec 03-views §3.1, decision 156): one row per item — type icon, title
 * (its Open button, `workspace.nav.focus`), badge, the summary line, or for a leaf its thumbnail
 * view embedded in the row frame, the location for a query's matches and a bin item's facts
 * (`binDetails`, decision 198) — in a multi-selectable
 * listbox (spec 03-views §3.3). Each row is a shell frame (`data-chlorofil-card`) with the card
 * menu (`⋮`, right-click, Shift+F10, long-press).
 */
export function LayoutRows({
  items,
  label,
  actions,
  selection,
  query,
}: {
  items: readonly LayoutItem[];
  label: string;
  actions: CardActions;
  selection: LayoutSelection;
  /** The items are a query's matches: rows show their location and carry `data-query-item`. */
  query: boolean;
}) {
  return (
    <div role="listbox" aria-multiselectable="true" aria-label={label} className={layoutRows}>
      {items.map((item) => (
        <LayoutRow
          key={item.id}
          item={item}
          actions={actions}
          selection={selection}
          selected={selection.selected.includes(item.id)}
          tabbable={selection.active === item.id}
          query={query}
        />
      ))}
    </div>
  );
}

const LayoutRow = memo(function LayoutRow({
  item,
  actions,
  selection,
  selected,
  tabbable,
  query,
}: {
  item: LayoutItem;
  actions: CardActions;
  selection: LayoutSelection;
  selected: boolean;
  tabbable: boolean;
  query: boolean;
}) {
  const { id, node, read } = item;
  const Icon = typeIconFor(node);
  const readOnly = useWorkspace((state) => selectReadOnly(state, id));
  const menu = useContextMenuTriggers((opener, at) =>
    actions.openMenu({ cardId: id, opener, trigger: "context", ...(at ? { at } : {}) }),
  );
  const open = () => actions.focus(id);
  const { summary } = read;
  const line = summary.text ?? summary.status?.label ?? "";
  const facts = item.bin ? binDetails(actions.config.strings, item.bin.item, item.bin.archive) : "";
  return (
    <div
      role="option"
      aria-selected={selected}
      aria-label={read.meta.title}
      data-layout-item={id}
      data-query-item={query ? id : undefined}
      data-chlorofil-card={id}
      data-leaf={item.leaf ? "" : undefined}
      data-readonly={readOnly ? "" : undefined}
      tabIndex={tabbable ? 0 : -1}
      className={layoutRow(selected)}
      {...menu}
      onFocus={(e) => {
        if (e.target === e.currentTarget) selection.setActive(id);
      }}
      onKeyDown={(e) => {
        menu.onKeyDown(e);
        if (e.defaultPrevented) return;
        if (selection.onItemKey(e, id, open)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            className={layoutRowTitle}
            onClick={(e) => {
              e.stopPropagation();
              open();
            }}
          >
            {read.meta.title}
          </button>
          <SummaryBadge summary={summary} />
        </div>
        {query && read.location ? (
          <p className="truncate text-xs text-muted-foreground" title={read.location}>
            {read.location}
          </p>
        ) : null}
        {facts ? (
          <p data-bin-facts="" className="truncate text-xs text-muted-foreground" title={facts}>
            {facts}
          </p>
        ) : null}
        {item.leaf ? (
          <div className="flex min-h-0 flex-col text-sm">
            <CardViewHost node={node} size="thumbnail" strings={actions.config.strings} />
          </div>
        ) : line ? (
          <p className="line-clamp-2 break-words text-xs text-muted-foreground">{line}</p>
        ) : null}
      </div>
      <CardMenuButton size="xs" cardId={id} actions={actions} />
    </div>
  );
});
