import { type ReactNode, useMemo, useState } from "react";
import {
  type CardNode,
  type LayoutSpec,
  selectDisplayNumber,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { useCommandRegistry, useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { LayoutIcon } from "@/components/card/CardIcon";
import { CardThumbnail } from "@/components/card/CardThumbnail";
import { resolveIcon } from "@/components/icons";
import {
  bulkButton,
  bulkBar,
  layoutFrame,
  tabsLayoutFrame,
  binTileGrid,
  layoutGroupHeading,
  layoutIconGrid,
} from "@/shell-common/classes";
import { tileGridFor } from "@/shell-common/tiles";
import {
  type LayoutGroup,
  type LayoutItem,
  layoutOrder,
  layoutSource,
  nextTableSort,
  tableColumns,
  type TableSort,
  valueText,
} from "@/shell-common/layouts";
import { binDetails } from "@/shell-common/binFacts";
import { bulkItems, layoutItemAt, selectedText } from "@/shell-common/selection";
import { LayoutRows } from "./LayoutRows";
import { TileGrid } from "./TileGrid";
import { LayoutTable } from "./LayoutTable";
import { LayoutBoard, LayoutCalendar, LayoutTimeline } from "./LayoutDated";
import { TabsLayout } from "./TabsLayout";
import { CanvasLayout } from "./CanvasLayout";
import { canvasOptions } from "@/shell-common/canvas";
import { cn } from "@/lib/cn";
import { useLayoutSelection } from "./selection";

const selectState = (state: WorkspaceState) => state;

interface CardLayoutProps {
  /** The card whose view mounted the layout: its children, or the reader of the query. */
  readonly ownerId: string;
  readonly spec: LayoutSpec;
  readonly actions: CardActions;
  /**
   * The tiles of a grid (the non-leaf items), drawn by the host (the stage's or the dock's grid);
   * absent = a plain grid of thumbnails.
   */
  readonly renderTiles?: (nodes: readonly CardNode[]) => ReactNode;
}

/**
 * A shell-owned layout of a set of cards (spec 03-views §3, decision 154), what `ctx.mountLayout`
 * renders in the React shell: the items of the spec (`layoutSource`), as a grid of thumbnails
 * (leaf cards as rows under it, decision 156; a bin's items captioned with their facts, decision
 * 198), every item as an icon cell (decision 209), list rows, a table, a board, a calendar, a
 * timeline or a canvas (decision 254). Above them, while some of its items are selected, the bulk
 * bar (spec 03-views §3.3).
 * Ctrl/Cmd- and Shift-clicks on any item — row, tile, icon cell, board tile, calendar item,
 * timeline bar — select before the item sees them (decision 201), in the layout's drawn order
 * (`layoutOrder`).
 * Rules and models are shell-common's (`layouts.ts`, `selection.ts`), shared with the Web
 * Components shell.
 */
export function CardLayout({ ownerId, spec, actions, renderTiles }: CardLayoutProps) {
  const state = useWorkspace(selectState);
  const { strings } = actions.config;
  const source = useMemo(() => layoutSource(state, ownerId, spec), [state, ownerId, spec]);
  const [sort, setSort] = useState<TableSort | null>(null);
  const ordered = useMemo(
    () => layoutOrder(state, source, spec, strings, sort),
    [state, source, spec, strings, sort],
  );
  const selection = useLayoutSelection(ordered);
  const owner = selectNode(state.tree, ownerId);
  const label = owner?.title ?? "";
  const query = spec.source !== "children";
  const grouped = !!spec.options?.group;
  const groups = (render: (items: readonly LayoutItem[]) => ReactNode) =>
    grouped
      ? source.groups.map((g) => <Group key={g.key} state={state} group={g} render={render} />)
      : render(source.items);
  const body = (() => {
    switch (spec.layout) {
      case "grid":
        return groups((items) => {
          const tileItems = items.filter((i) => !i.leaf);
          const tiles = tileItems.map((i) => i.node);
          const leaves = items.filter((i) => i.leaf);
          return (
            <>
              {tiles.length > 0 ? (
                tileItems.some((i) => i.bin) ? (
                  <div className={binTileGrid}>
                    {tileItems.map((item) => (
                      <BinTile key={item.id} state={state} item={item} actions={actions} />
                    ))}
                  </div>
                ) : renderTiles && !grouped ? (
                  renderTiles(tiles)
                ) : (
                  <TileGrid
                    grid={tileGridFor(spec.layout, spec.options)}
                    nodes={tiles}
                    actions={actions}
                    render={(node, span, grid) => (
                      <CardThumbnail
                        key={node.id}
                        node={node}
                        number={selectDisplayNumber(state.tree, node.id)}
                        actions={actions}
                        cols={span.cols}
                        rows={span.rows}
                        shape={span.shape}
                        breakpoint={span.breakpoint}
                        grid={grid}
                      />
                    )}
                  />
                )
              ) : null}
              {leaves.length > 0 ? (
                <LayoutRows
                  items={leaves}
                  label={label}
                  actions={actions}
                  selection={selection}
                  query={query}
                />
              ) : null}
            </>
          );
        });
      case "icons":
        return groups((items) => (
          <div data-layout-icons="" className={layoutIconGrid}>
            {items.map((item) => (
              <LayoutIcon
                key={item.id}
                node={item.node}
                number={selectDisplayNumber(state.tree, item.id)}
                actions={actions}
              />
            ))}
          </div>
        ));
      case "list":
        return groups((items) => (
          <LayoutRows
            items={items}
            label={label}
            actions={actions}
            selection={selection}
            query={query}
          />
        ));
      case "table": {
        const columns = tableColumns(state, source.items, spec.options, strings, !query);
        return groups((items) => (
          <LayoutTable
            state={state}
            items={items}
            columns={columns}
            sort={sort}
            onSort={(key) => setSort((current) => nextTableSort(current, key))}
            actions={actions}
            selection={selection}
            label={label}
          />
        ));
      }
      case "board":
        return (
          <LayoutBoard
            state={state}
            items={source.items}
            options={spec.options}
            actions={actions}
          />
        );
      case "calendar":
        return (
          <LayoutCalendar
            state={state}
            items={source.items}
            selected={selection.selected}
            options={spec.options}
            actions={actions}
          />
        );
      case "timeline":
        return (
          <LayoutTimeline
            state={state}
            items={source.items}
            selected={selection.selected}
            options={spec.options}
            actions={actions}
          />
        );
      case "tabs":
        return <TabsLayout ownerId={ownerId} spec={spec} actions={actions} />;
      case "canvas": {
        const leaves = source.items.filter((i) => i.leaf);
        return (
          <>
            <CanvasLayout
              state={state}
              nodes={source.items.filter((i) => !i.leaf).map((i) => i.node)}
              options={canvasOptions(state, ownerId, spec)}
              actions={actions}
            />
            {leaves.length > 0 ? (
              <LayoutRows
                items={leaves}
                label={label}
                actions={actions}
                selection={selection}
                query={query}
              />
            ) : null}
          </>
        );
      }
    }
  })();
  return (
    <div
      data-layout={spec.layout}
      {...(spec.layout === "tabs" ? { "data-layout-tabs": "" } : {})}
      data-layout-owner={ownerId}
      data-layout-count={source.items.length}
      className={cn(layoutFrame, spec.layout === "tabs" && tabsLayoutFrame)}
      onClickCapture={(e) => {
        const id = layoutItemAt(e.nativeEvent.composedPath(), e.currentTarget, ordered);
        if (id !== undefined) selection.onItemClick(e, id);
      }}
    >
      {selection.selected.length > 0 ? (
        <BulkBar state={state} ids={selection.selected} actions={actions} />
      ) : null}
      {body}
    </div>
  );
}

/**
 * A bin item's tile in a grid (decision 198): the thumbnail at 1×2 (bins keep uniform tiles), with
 * the item's facts (`binDetails`) as a caption under it, its full text the tooltip.
 */
function BinTile({
  state,
  item,
  actions,
}: {
  state: WorkspaceState;
  item: LayoutItem;
  actions: CardActions;
}) {
  const facts = item.bin ? binDetails(actions.config.strings, item.bin.item, item.bin.archive) : "";
  return (
    <div data-bin-tile={item.id} className="flex min-w-0 flex-col gap-1">
      <CardThumbnail
        node={item.node}
        number={selectDisplayNumber(state.tree, item.id)}
        actions={actions}
      />
      {facts ? (
        <p data-bin-facts="" className="truncate px-1 text-xs text-muted-foreground" title={facts}>
          {facts}
        </p>
      ) : null}
    </div>
  );
}

/** A group header and its items (spec 03-views §3.1 `group`). */
function Group({
  state,
  group,
  render,
}: {
  state: WorkspaceState;
  group: LayoutGroup;
  render: (items: readonly LayoutItem[]) => ReactNode;
}) {
  return (
    <section data-layout-group={group.key} className="flex flex-col gap-2">
      <h3 className={layoutGroupHeading}>{valueText(state, group.value) || "—"}</h3>
      {render(group.items)}
    </section>
  );
}

/**
 * The bulk bar (spec 03-views §3.3, 05-shell §4.10): the count (a polite live line) and the bulk
 * items, each one registry call with the selection; a refused item is disabled with its reason.
 */
function BulkBar({
  state,
  ids,
  actions,
}: {
  state: WorkspaceState;
  ids: readonly string[];
  actions: CardActions;
}) {
  const registry = useCommandRegistry();
  const { strings } = actions.config;
  const items = bulkItems(registry, strings, state, ids, { openPicker: actions.openPicker });
  return (
    <div role="toolbar" aria-label={strings.bulkActions} data-bulk-bar="" className={bulkBar}>
      <span role="status" aria-live="polite" className="font-medium">
        {selectedText(strings, ids.length)}
      </span>
      {items.map((item) => {
        const Icon = resolveIcon(typeof item.icon === "string" ? { name: item.icon } : item.icon);
        return (
          <button
            key={item.key}
            type="button"
            data-bulk={item.key}
            aria-disabled={item.disabledReason !== null ? "true" : undefined}
            title={item.disabledReason ?? undefined}
            aria-description={item.disabledReason ?? undefined}
            className={bulkButton}
            onClick={() => {
              if (item.disabledReason === null) item.onSelect();
            }}
          >
            <Icon size={14} aria-hidden="true" />
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
