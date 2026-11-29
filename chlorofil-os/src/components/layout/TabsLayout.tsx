/**
 * The `tabs` layout (spec 03-views §3.1, 10-shell-conformance §3.6, plan decisions 245–247):
 * a tablist strip with roving tabindex, close buttons and "+N" overflow, and the active
 * child's full view (or thumbnail if leaf) in the tabpanel.
 */
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import {
  DOCK_TYPE,
  type LayoutSpec,
  isLeafType,
  selectDisplayNumber,
  selectNode,
  type WorkspaceState,
} from "@/core";
import { useCommandRegistry, useToolList, useWorkspace } from "@/bindings/react";
import { AddButton } from "@/components/card/CardToolbar";
import { toolbarModel } from "@/shell-common/controls";
import type { CardActions } from "@/components/cardActions";
import { typeIconFor } from "@/components/typeIcon";
import { CardViewHost } from "@/components/host/CardViewHost";
import { MenuButton } from "@/components/ui/Menu";
import { useContextMenuTriggers } from "@/components/useLongPress";
import { NEST_RING, useTileDrag } from "@/components/card/useTileDrag";
import { IconButton } from "@/components/ui/IconButton";
import { NumberBadge } from "@/components/ui/NumberBadge";
import {
  tabCloseButton,
  tabItem,
  tabItemActive,
  tabListStrip,
  tabMeasureRow,
  tabMoreButton,
  tabPanel,
  tabsCard,
  TABS_LAYOUT_HOST,
} from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { fill } from "@/shell-common/strings";
import { runLayoutCall } from "@/shell-common/layouts";
import {
  activateTabCall,
  closeTabCalls,
  nextTabId,
  partitionTabs,
  type TabItem,
  tabsModelOf,
  tabsThatFit,
} from "@/shell-common/tabsLayout";

interface TabsLayoutProps {
  readonly ownerId: string;
  readonly spec: LayoutSpec;
  readonly actions: CardActions;
}

const selectTree = (state: WorkspaceState) => state.tree;

/**
 * The tabs layout component: on the stage a card-framed strip and panel; in a dock card the
 * dock's frame holds it, and one docked card shows without a strip.
 */
export function TabsLayout({ ownerId, spec, actions }: TabsLayoutProps) {
  const tree = useWorkspace(selectTree);
  const registry = useCommandRegistry();
  const { strings } = actions.config;
  const owner = selectNode(tree, ownerId);
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const stripRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [maxVisible, setMaxVisible] = useState(Number.POSITIVE_INFINITY);

  const model = useMemo(() => (owner ? tabsModelOf(tree, owner) : null), [tree, owner]);

  const items = useMemo(() => model?.items ?? [], [model]);
  useToolList("ui");
  const addRef = useRef<HTMLSpanElement>(null);
  const pendingAdd = useRef<ReadonlySet<string> | null>(null);
  const addModel =
    owner && owner.type !== DOCK_TYPE && spec.options?.newTab !== false
      ? toolbarModel(registry, strings, owner, "full", actions.shareTool()).add
      : null;
  const add = addModel?.shown ? addModel : null;
  const hasAdd = add !== null;
  const { visible, overflow } = useMemo(
    () => partitionTabs(items, maxVisible),
    [items, maxVisible],
  );

  useLayoutEffect(() => {
    const strip = stripRef.current;
    const row = measureRef.current;
    if (!strip || !row) return;
    const measure = () => {
      const cells = Array.from(row.children) as HTMLElement[];
      const more = cells.pop();
      const style = getComputedStyle(strip);
      const gap = parseFloat(style.columnGap) || 0;
      const plus = addRef.current ? addRef.current.offsetWidth + gap : 0;
      const available =
        strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - plus;
      setMaxVisible(
        tabsThatFit(
          cells.map((c) => c.offsetWidth),
          available,
          (more?.offsetWidth ?? 0) + gap,
          gap,
        ),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(strip);
    return () => ro.disconnect();
  }, [items, hasAdd]);

  useEffect(() => {
    const before = pendingAdd.current;
    const fresh = before && owner ? items.find((it) => !before.has(it.id)) : undefined;
    if (!fresh || !owner) return;
    pendingAdd.current = null;
    void runLayoutCall(registry, strings, activateTabCall(owner, fresh));
  }, [items, owner, registry, strings]);

  const onActivate = (tab: TabItem) => {
    if (owner) {
      void runLayoutCall(registry, strings, activateTabCall(owner, tab));
    }
  };

  const onClose = (tab: TabItem) => {
    if (owner) {
      void (async () => {
        for (const call of closeTabCalls(owner, tab)) {
          if (!(await runLayoutCall(registry, strings, call))) return;
        }
      })();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target =
      e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('[role="tab"]') : null;
    if (!target) return;
    const currentId = target.getAttribute("data-layout-item");
    if (!currentId) return;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prevId = nextTabId(visible, currentId, "prev");
      if (prevId) {
        stripRef.current?.querySelector<HTMLElement>(`[data-layout-item="${prevId}"]`)?.focus();
      }
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const nextId = nextTabId(visible, currentId, "next");
      if (nextId) {
        stripRef.current?.querySelector<HTMLElement>(`[data-layout-item="${nextId}"]`)?.focus();
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      const homeId = nextTabId(visible, currentId, "home");
      if (homeId) {
        stripRef.current?.querySelector<HTMLElement>(`[data-layout-item="${homeId}"]`)?.focus();
      }
    } else if (e.key === "End") {
      e.preventDefault();
      const endId = nextTabId(visible, currentId, "end");
      if (endId) {
        stripRef.current?.querySelector<HTMLElement>(`[data-layout-item="${endId}"]`)?.focus();
      }
    } else if (e.key === "Enter" || e.key === " ") {
      if (e.target instanceof HTMLElement && e.target.closest("[data-tab-close]")) {
        return;
      }
      e.preventDefault();
      const tab = visible.find((t) => t.id === currentId);
      if (tab) onActivate(tab);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const tab = visible.find((t) => t.id === currentId);
      if (tab) onClose(tab);
    }
  };

  const bare = owner?.type === DOCK_TYPE && items.length === 1;
  const activeTabElId = model?.activeItem ? `${baseId}-tab-${model.activeItem.id}` : undefined;

  return (
    <div className={owner?.type === DOCK_TYPE ? TABS_LAYOUT_HOST : tabsCard}>
      {bare ? null : (
        <div
          ref={stripRef}
          role="tablist"
          data-tab-strip=""
          aria-orientation="horizontal"
          className={tabListStrip}
          onKeyDown={onKeyDown}
        >
          {visible.map((tab) => (
            <TabTile
              key={tab.id}
              tab={tab}
              id={`${baseId}-tab-${tab.id}`}
              panelId={panelId}
              number={selectDisplayNumber(tree, tab.targetId)}
              actions={actions}
              onActivate={onActivate}
              onClose={onClose}
            />
          ))}
          {add && owner ? (
            <span ref={addRef} className="mb-1 shrink-0">
              <AddButton
                size="xs"
                node={owner}
                label={add.label}
                types={add.types}
                actions={actions}
                disabledReason={add.reason}
                onAdd={() => {
                  pendingAdd.current = new Set(items.map((it) => it.id));
                }}
              />
            </span>
          ) : null}
          {overflow.length > 0 ? (
            <MenuButton
              menuLabel={fill(strings.tabsMore, { n: overflow.length })}
              entries={() =>
                overflow.map((tab) => ({
                  kind: "item",
                  key: tab.id,
                  label: tab.title,
                  onSelect: () => onActivate(tab),
                }))
              }
            >
              {(trigger) => (
                <button
                  type="button"
                  {...trigger}
                  aria-label={fill(strings.tabsMore, { n: overflow.length })}
                  data-tab-more={overflow.length}
                  className={tabMoreButton}
                >
                  +{overflow.length}
                </button>
              )}
            </MenuButton>
          ) : null}
          <div ref={measureRef} aria-hidden="true" className={tabMeasureRow}>
            {items.map((tab) => {
              const Icon = typeIconFor(tab.targetNode);
              return (
                <span key={tab.id} className={tabItem}>
                  <Icon size={16} className="shrink-0" />
                  <NumberBadge value={selectDisplayNumber(tree, tab.targetId)} tone="subtle" />
                  <span className="min-w-0 truncate">{tab.title}</span>
                  <span className="-mr-1 h-6 w-6 shrink-0" />
                </span>
              );
            })}
            <span className={tabMoreButton}>+{items.length}</span>
          </div>
        </div>
      )}

      <div
        {...(bare ? {} : { role: "tabpanel", "aria-labelledby": activeTabElId, tabIndex: 0 })}
        id={panelId}
        data-tab-panel={model?.activeTargetId ?? ""}
        className={tabPanel}
      >
        {model?.activeTargetNode ? (
          <CardViewHost
            key={model.activeTargetNode.id}
            node={model.activeTargetNode}
            size={isLeafType(model.activeTargetNode.type) ? "thumbnail" : "full"}
            strings={strings}
          />
        ) : (
          <div className="py-8 text-center text-sm text-muted-foreground">
            {strings.containerEmpty}
          </div>
        )}
      </div>
    </div>
  );
}

interface TabTileProps {
  readonly tab: TabItem;
  readonly id: string;
  readonly panelId: string;
  readonly number: string;
  readonly actions: CardActions;
  readonly onActivate: (tab: TabItem) => void;
  readonly onClose: (tab: TabItem) => void;
}

/**
 * One tab tile (DS §3.12): its card menu is the shown card's (spec 05-shell §3.1: right-click,
 * Shift+F10 / ContextMenu, long-press), the docked card X for a dock tab. A drag source and drop
 * target for the child (the dock: the link) as a thumbnail is (spec 03-views §3.1, §4): its edges
 * reorder the strip by `orderKey`.
 */
function TabTile({ tab, id, panelId, number, actions, onActivate, onClose }: TabTileProps) {
  const Icon = typeIconFor(tab.targetNode);
  const menu = useContextMenuTriggers((opener, at) =>
    actions.openMenu({ cardId: tab.targetId, opener, trigger: "context", ...(at ? { at } : {}) }),
  );
  const { movable, dragging, nesting, source, target } = useTileDrag(tab.node, actions);
  return (
    <div
      {...menu}
      {...target}
      draggable={movable}
      onDragStart={(e) => {
        if (!movable) {
          e.preventDefault();
          return;
        }
        source.onDragStart(e);
      }}
      onDragEnd={source.onDragEnd}
      data-dragging={dragging ? "true" : undefined}
      id={id}
      role="tab"
      data-card-id={tab.targetId}
      data-layout-item={tab.id}
      aria-selected={tab.active}
      aria-controls={panelId}
      tabIndex={tab.active ? 0 : -1}
      className={cn(tabItem, tab.active && tabItemActive, nesting && NEST_RING)}
      onClick={() => onActivate(tab)}
    >
      <Icon size={16} className="shrink-0" aria-hidden="true" />
      <NumberBadge value={number} tone="subtle" />
      <span className="min-w-0 truncate">{tab.title}</span>
      <IconButton
        icon={X}
        size="xs"
        label={actions.config.strings.closeTab}
        tabIndex={-1}
        data-tab-close=""
        className={tabCloseButton}
        onClick={(e) => {
          e.stopPropagation();
          onClose(tab);
        }}
      />
    </div>
  );
}
