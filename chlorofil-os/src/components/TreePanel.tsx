import {
  type KeyboardEvent,
  memo,
  type MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronRight, EllipsisVertical } from "lucide-react";
import {
  type CardId,
  type CardNode,
  selectHomePath,
  selectInBin,
  selectSummary,
  type TreeRow,
  type WorkspaceState,
} from "@/core";
import { useWorkspace } from "@/bindings/react";
import { useCardMotion } from "@/components/hooks";
import { SummaryBadge } from "@/components/ui";
import type { SelectGesture } from "@/shell-common/selection";
import { typeIconFor } from "@/components/typeIcon";
import { useContextMenuTriggers } from "@/components/useLongPress";
import {
  TREE_CONTROL_ICON,
  treeChevron,
  treeChevronSpace,
  treeList,
  treeRow,
  treeRowMenu,
} from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { binLabel, tabbableRowId, treeKeyAction, treeRowIndent } from "@/shell-common/tree";

/** Where a row's card menu opens: its row element, and the pointer position if any. */
export type RowMenuHandler = (id: CardId, row: HTMLElement, at?: { x: number; y: number }) => void;

interface NavTreeProps {
  readonly id: string;
  /** "Pinned", "Recent" or "Cards": the tree's accessible name (spec 05-shell §2.3). */
  readonly label: string;
  readonly rows: readonly TreeRow[];
  /** The whole workspace tree, for the rows' home-path tooltips. */
  readonly tree: CardNode;
  readonly focusId: CardId;
  readonly onActivate: (id: CardId) => void;
  readonly onMenu: RowMenuHandler;
  /** Cards only: chevron and Right / Left (`ui.tree.setExpanded`). */
  readonly onToggle?: (id: CardId, expanded: boolean) => void;
  /** Pinned only: Alt+Shift+↑/↓ (`ui.pins.move`). */
  readonly onMovePin?: (id: CardId, offset: -1 | 1) => void;
  /**
   * Pinned only: the suffix of a row whose card is in a bin ("In trash" / "Archived", spec 05-shell
   * §2.3, §4.7).
   */
  readonly inTrashLabel?: string;
  readonly inArchiveLabel?: string;
  /**
   * Cards only (spec 05-shell §2.3, decision 157): the tree is multi-selectable; `selection` is the
   * shell selection, `onSelect` toggles (Ctrl/Cmd+click, Space) or extends (Shift+click) it among
   * the siblings of one parent, and `onExtend` extends it to the sibling `step` away (Shift+↑/↓),
   * calling `moveTo` with that row first.
   */
  readonly selection?: readonly CardId[];
  readonly onSelect?: (id: CardId, gesture: SelectGesture) => void;
  readonly onExtend?: (row: TreeRow, step: -1 | 1, moveTo: (id: CardId) => void) => void;
}

function rowElement(list: HTMLElement | null, id: CardId): HTMLElement | null {
  return list?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`) ?? null;
}

const plain = (e: KeyboardEvent) => !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

/**
 * One navigation panel tree (spec 05-shell §2.3, WAI-ARIA APG tree view, single-select): Pinned,
 * Recent (flat) or Cards (the hierarchy). One tab stop with a roving tabindex: the last active row,
 * initially the focused card's row, else the first. The highlight (`aria-current="page"`) is
 * derived from `focusId` only. Rows show the type icon and title, never a display number. A row not
 * shown hands the tab stop to its nearest shown ancestor; the focused card's row auto-reveals (spec
 * 05-shell §2.3). Plain keys are consumed (spec 05-shell §2.4 rule 1); other chords are left to the
 * shell (spec 05-shell §2.6).
 */
export function NavTree({
  id,
  label,
  rows,
  tree,
  focusId,
  onActivate,
  onMenu,
  onToggle,
  onMovePin,
  inTrashLabel,
  inArchiveLabel,
  selection,
  onSelect,
  onExtend,
}: NavTreeProps) {
  const listRef = useRef<HTMLDivElement>(null);
  useCardMotion(listRef);

  const [activeId, setActiveId] = useState<CardId>(focusId);
  const [lastFocusId, setLastFocusId] = useState(focusId);
  if (lastFocusId !== focusId) {
    setLastFocusId(focusId);
    setActiveId(focusId);
  }
  const tabbableId = useMemo(() => tabbableRowId(rows, tree, activeId), [rows, tree, activeId]);

  useEffect(() => {
    rowElement(listRef.current, focusId)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);

  const onRowKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>, row: TreeRow) => {
      const moveTo = (rowId: CardId | undefined) => {
        if (rowId === undefined) return;
        setActiveId(rowId);
        rowElement(listRef.current, rowId)?.focus();
      };
      const shiftOnly = e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
      if (onMovePin && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        onMovePin(row.node.id, e.key === "ArrowUp" ? -1 : 1);
        requestAnimationFrame(() => rowElement(listRef.current, row.node.id)?.focus());
      } else if (onExtend && shiftOnly && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        onExtend(row, e.key === "ArrowUp" ? -1 : 1, moveTo);
      } else if (!plain(e)) {
        return;
      } else {
        const action = treeKeyAction(rows, row, e.key, !!onSelect);
        if (!action) return;
        if (action.kind === "move") moveTo(action.id);
        else if (action.kind === "toggle") onToggle?.(action.id, action.expanded);
        else if (action.kind === "select") onSelect?.(action.id, "toggle");
        else onActivate(action.id);
      }
      e.preventDefault();
      e.stopPropagation();
    },
    [rows, onToggle, onActivate, onMovePin, onSelect, onExtend],
  );

  return (
    <div
      ref={listRef}
      id={id}
      role="tree"
      aria-label={label}
      aria-multiselectable={onSelect ? true : undefined}
      className={treeList}
    >
      {rows.map((row) => (
        <NavRow
          key={row.node.id}
          row={row}
          homePath={selectHomePath(tree, row.node.id)}
          inTrash={binLabel(selectInBin(tree, row.node.id), inTrashLabel, inArchiveLabel)}
          current={row.node.id === focusId}
          tabbable={row.node.id === tabbableId}
          selected={onSelect ? (selection?.includes(row.node.id) ?? false) : undefined}
          onSelect={onSelect}
          onActivate={onActivate}
          onToggle={onToggle}
          onKeyDown={onRowKeyDown}
          onFocusRow={setActiveId}
          onMenu={onMenu}
        />
      ))}
    </div>
  );
}

interface NavRowProps {
  row: TreeRow;
  homePath: string;
  /** The "In trash" suffix of a pinned card in trash: its row is muted. */
  inTrash: string | undefined;
  current: boolean;
  tabbable: boolean;
  /** `aria-selected` in a multi-selectable tree; undefined elsewhere. */
  selected: boolean | undefined;
  onSelect: ((id: CardId, gesture: SelectGesture) => void) | undefined;
  onActivate: (id: CardId) => void;
  onToggle: ((id: CardId, expanded: boolean) => void) | undefined;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>, row: TreeRow) => void;
  onFocusRow: (id: CardId) => void;
  onMenu: RowMenuHandler;
}

/**
 * 32px rows, 44px on coarse pointers (spec 05-shell §2.3, §2.8). The chevron and the `⋮` card-menu
 * affordance are pointer-only and hidden from the accessibility tree; the `⋮` shows on hover,
 * never on devices without hover (spec 05-shell §2.3).
 */
const NavRow = memo(function NavRow({
  row,
  homePath,
  inTrash,
  current,
  tabbable,
  selected,
  onSelect,
  onActivate,
  onToggle,
  onKeyDown,
  onFocusRow,
  onMenu,
}: NavRowProps) {
  const { node, level, expanded } = row;
  const Icon = typeIconFor(node);
  const menuTriggers = useContextMenuTriggers((opener, at) => onMenu(node.id, opener, at));
  const openFromDots = (e: MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    const rowEl = e.currentTarget.closest<HTMLElement>('[role="treeitem"]');
    if (rowEl) onMenu(node.id, rowEl);
  };
  return (
    <div
      role="treeitem"
      data-tree-id={node.id}
      aria-level={level}
      aria-setsize={row.setSize}
      aria-posinset={row.posInSet}
      aria-expanded={expanded}
      aria-current={current ? "page" : undefined}
      aria-selected={selected}
      aria-label={inTrash ? `${node.title}, ${inTrash}` : node.title}
      title={homePath}
      tabIndex={tabbable ? 0 : -1}
      {...menuTriggers}
      onClick={(e) => {
        if (onSelect && row.parentId !== undefined && (e.ctrlKey || e.metaKey || e.shiftKey)) {
          e.preventDefault();
          onSelect(node.id, e.shiftKey ? "range" : "toggle");
          return;
        }
        onActivate(node.id);
      }}
      onKeyDown={(e) => {
        menuTriggers.onKeyDown(e);
        if (!e.isDefaultPrevented()) onKeyDown(e, row);
      }}
      onFocus={() => onFocusRow(node.id)}
      style={{ paddingLeft: treeRowIndent(level) }}
      className={treeRow(current, selected)}
    >
      {onToggle && expanded !== undefined && row.parentId !== undefined ? (
        <span
          aria-hidden="true"
          data-tree-chevron=""
          onClick={(e) => {
            e.stopPropagation();
            onToggle(node.id, !expanded);
          }}
          className={treeChevron}
        >
          <ChevronRight
            size={TREE_CONTROL_ICON}
            className={cn("transition-transform", expanded && "rotate-90")}
          />
        </span>
      ) : (
        <span aria-hidden="true" className={treeChevronSpace} />
      )}
      <Icon size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      <span className={cn("min-w-0 flex-1 truncate", inTrash && "text-muted-foreground")}>
        {node.title}
        {inTrash ? <span className="ml-1.5 text-xs leading-4">· {inTrash}</span> : null}
      </span>
      <RowBadge cardId={node.id} />
      <span
        aria-hidden="true"
        tabIndex={-1}
        data-row-menu=""
        onClick={openFromDots}
        className={treeRowMenu}
      >
        <EllipsisVertical size={TREE_CONTROL_ICON} />
      </span>
    </div>
  );
});

/** A row's summary badge (spec 05-shell §4.11), at the end of the row. */
function RowBadge({ cardId }: { cardId: CardId }) {
  const summary = useWorkspace((state: WorkspaceState) => selectSummary(state.tree, cardId));
  return <SummaryBadge summary={summary} />;
}
