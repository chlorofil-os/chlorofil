import {
  type CSSProperties,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
} from "react";
import { ChevronDown, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import {
  type CardId,
  type PanelSection,
  type PanelView,
  PANEL_WIDTH,
  selectPinnedRows,
  selectRecentRows,
  selectVisibleTreeRows,
  type TreeRow,
  type WorkspaceState,
} from "@/core";
import { createHoverPeek } from "@/core/browser/panel";
import { usePointerDownOutside } from "@/components/hooks";
import { NavTree, type RowMenuHandler } from "@/components/TreePanel";
import { IconButton } from "@/components/ui";
import { MENU_POPUP_ATTR } from "@/shell-common/menuEntries";
import {
  useCommandRegistry,
  useControllerSnapshot,
  useControllerWatch,
  useExpandedRows,
  useFocusId,
  usePanelView,
  useUiCall,
  useWorkspace,
  useWorkspaceStore,
  useWorkspaceTree,
} from "@/bindings/react";
import type { PanelFocus } from "@/shell-common/panelController";
import { captureExit } from "@/shell-common/overlays";
import type { SelectGesture } from "@/shell-common/selection";
import { extendRowSelection, selectRow } from "@/shell-common/selectionController";
import {
  focusRing,
  navPanelFrame,
  navSectionHeading,
  PANEL_WIDTH_VAR,
  panelResizeHandle,
  scrollArea,
} from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { activeFocusTarget, modKeyHint, modKeyShortcut, nothingFocused } from "@/lib/dom";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { NAV_PANEL_ID, NAV_TREE_IDS, PANEL_TOGGLE_ATTR, PEEK_BLOCKERS } from "@/shell-common/tree";
import { useShellModel } from "@/state/shellModel";
import { ResizeHandle } from "./ResizeHandle";
import { WorkspaceMenu } from "./WorkspaceMenu";

const NO_SELECTION: readonly CardId[] = [];

const selectCollapsed = (state: WorkspaceState) => state.ui.collapsedSections;
const selectSelection = (state: WorkspaceState) => state.ui.selection;

/**
 * The navigation panel toggle (spec 05-shell §1.2, §2.3): `[≡]` in the stage title bar (`cards`) or
 * the first control of the top bar (`classic`); `ui.panel.toggle` either way.
 */
export function PanelToggle() {
  const { actions, panel } = useShellModel();
  const { strings } = actions.config;
  const call = useUiCall();
  const { open } = usePanelView(panel.state);
  return (
    <IconButton
      icon={open ? PanelLeftClose : PanelLeftOpen}
      label={open ? strings.hidePanel : strings.showPanel}
      aria-expanded={open}
      aria-controls={NAV_PANEL_ID}
      aria-keyshortcuts={modKeyShortcut("\\")}
      className="shrink-0"
      {...{ [PANEL_TOGGLE_ATTR]: "" }}
      onClick={() => void call("ui.panel.toggle")}
    />
  );
}

interface NavPanelProps {
  /** Layout `classic`: an overlay starts below the top bar. */
  belowTopBar?: boolean;
  /** Appended last to the panel container's classes (spec 05-shell §9; precedence: `cn`). */
  className?: string | undefined;
}

/**
 * The navigation panel (spec 05-shell §2.3): docked at ≥ 1024px, else a non-modal overlay. Its
 * content is mounted only while it shows; the container stays, as the toggles' `aria-controls`
 * target. Menus it opened and dialogs over it are not "outside" for a press that closes it. On
 * hide an overlay leaves an exit copy, taken before the panel re-renders hidden.
 */
export function NavPanel({ belowTopBar = false, className }: NavPanelProps) {
  const { actions, panel: controller } = useShellModel();
  const panel = controller.state;
  const { view, width } = useControllerSnapshot(controller, controller.serverSnapshot);
  const containerRef = useRef<HTMLDivElement>(null);

  const isInside = useCallback(
    (target: Element) =>
      !!containerRef.current?.contains(target) || !!target.closest(`[${MENU_POPUP_ATTR}]`),
    [],
  );

  useControllerWatch(
    controller,
    (now) => now.view.visible,
    (visible, shown) => {
      const frame = containerRef.current;
      if (shown && !visible && frame?.dataset["panelMode"] === "overlay") {
        captureExit(frame, false)?.();
      }
    },
  );

  useEffect(
    () =>
      createHoverPeek(panel, {
        isInside,
        hasFocus: controller.hasFocus,
        blocked: () => !!document.querySelector(PEEK_BLOCKERS),
      }),
    [panel, controller, isInside],
  );

  usePointerDownOutside(
    view.floating,
    (target) =>
      target instanceof Element &&
      (isInside(target) ||
        !!target.closest(`[${PANEL_TOGGLE_ATTR}], [aria-modal="true"], [data-panel-scrim]`)),
    controller.pressOutside,
  );

  const focus = useRef<PanelFocus>();
  focus.current = {
    capture: activeFocusTarget,
    intoPanel: () => {
      const container = containerRef.current;
      const cardsTree = `#${NAV_TREE_IDS.cards}`;
      const target =
        container?.querySelector<HTMLElement>(`${cardsTree} [aria-current="page"]`) ??
        container?.querySelector<HTMLElement>(`${cardsTree} [tabindex="0"]`) ??
        container?.querySelector<HTMLElement>(`${cardsTree}-heading`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    },
    toStage: (nextFrame) => {
      if (nextFrame) requestAnimationFrame(() => focusStageHeading());
      else focusStageHeading();
    },
    restore: (captured) => {
      if (!(captured instanceof HTMLElement || captured instanceof SVGElement)) return false;
      if (!captured.isConnected || captured === document.body) return false;
      captured.focus();
      return true;
    },
    lost: nothingFocused,
    closeOrphanMenu: () => {
      const menu = actions.cardMenu.snapshot().request;
      if (!menu || menu.opener.isConnected) return false;
      actions.closeMenu();
      return true;
    },
  };
  const mounted = useRef(false);
  useEffect(() => {
    controller.settle(mounted.current ? focus.current : undefined);
    mounted.current = true;
  }, [controller, view]);

  const onActivate = useCallback(
    (id: CardId) => controller.activate(id, actions.navigate),
    [controller, actions.navigate],
  );

  const docked = view.mode === "docked" && view.open;
  return (
    <>
      {view.floating && !view.peek ? (
        <div
          aria-hidden="true"
          data-panel-scrim=""
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            controller.toggle(false);
          }}
          className="fixed inset-0 z-40 bg-black/50 sm:hidden"
        />
      ) : null}
      <div
        ref={containerRef}
        id={NAV_PANEL_ID}
        {...{ [ZOOM_SWAP_ATTR]: "panel" }}
        hidden={!view.visible}
        data-panel-mode={docked ? "docked" : "overlay"}
        data-peek={view.peek ? "" : undefined}
        onFocus={controller.focusIn}
        onBlur={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
            controller.focusOut();
          }
        }}
        className={cn(navPanelFrame(view.visible, docked, belowTopBar), className)}
        style={{ [PANEL_WIDTH_VAR]: `${String(width)}px` } as CSSProperties}
      >
        {view.visible ? (
          <>
            <PanelContent view={view} onActivate={onActivate} />
            <ResizeHandle
              width={width}
              range={PANEL_WIDTH}
              edge="right"
              label={actions.config.strings.resizePanel}
              className={panelResizeHandle}
              dataAttr="data-panel-resize"
              onDraft={controller.draftWidth}
              onCommit={controller.commitWidth}
            />
          </>
        ) : null}
      </div>
    </>
  );
}

/** The panel's contents; memoised so a resize drag redraws only the frame. */
const PanelContent = memo(function PanelContent({
  view,
  onActivate,
}: {
  view: PanelView;
  onActivate: (id: CardId) => void;
}) {
  const { actions } = useShellModel();
  const call = useUiCall();
  const tree = useWorkspaceTree();
  const focusId = useFocusId();
  const expandedRows = useExpandedRows();
  const pinned = useWorkspace(selectPinnedRows);
  const recent = useWorkspace(selectRecentRows);
  const collapsed = useWorkspace(selectCollapsed);
  const selection = useWorkspace(selectSelection);
  const store = useWorkspaceStore();
  const registry = useCommandRegistry();
  const cards = selectVisibleTreeRows(tree, expandedRows);
  const isCollapsed = (section: PanelSection) => collapsed?.includes(section) ?? false;

  const onToggle = useCallback(
    (id: CardId, expanded: boolean) => void call("ui.tree.setExpanded", { cardId: id, expanded }),
    [call],
  );
  const onMovePin = useCallback(
    (id: CardId, offset: -1 | 1) => {
      const index = pinned.findIndex((r) => r.node.id === id) + offset;
      if (index >= 0) void call("ui.pins.move", { cardId: id, index });
    },
    [call, pinned],
  );
  /** Selection among the siblings of one parent (spec 05-shell §2.3, decision 157). */
  const onSelect = useCallback(
    (id: CardId, gesture: SelectGesture) => {
      const state = store.getState();
      const rows = selectVisibleTreeRows(state.tree, state.ui.expandedRows);
      selectRow({ store, registry }, rows, id, gesture);
    },
    [store, registry],
  );
  const onExtend = useCallback(
    (row: TreeRow, step: -1 | 1, moveTo: (id: CardId) => void) =>
      extendRowSelection({ store, registry }, cards, row, step, moveTo),
    [store, registry, cards],
  );
  const onRowMenu = useCallback<RowMenuHandler>(
    (id, row, at) =>
      actions.openMenu({ cardId: id, opener: row, trigger: "context", ...(at ? { at } : {}) }),
    [actions],
  );
  /** Pinned rows add Move up / Move down to the card menu (spec 05-shell §3). */
  const onPinnedMenu = useCallback<RowMenuHandler>(
    (id, row, at) =>
      actions.openMenu({
        cardId: id,
        opener: row,
        trigger: "context",
        pinned: true,
        ...(at ? { at } : {}),
      }),
    [actions],
  );

  const treeProps = { tree, focusId, onActivate };
  const { strings } = actions.config;
  return (
    <nav aria-label={strings.workspaceNav} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 px-2 pt-2">
        <WorkspaceMenu header />
        {view.peek ? (
          <IconButton
            icon={PanelLeftOpen}
            label={strings.keepPanelOpen}
            onClick={() => void call("ui.panel.toggle", { open: true })}
          />
        ) : (
          <IconButton
            icon={PanelLeftClose}
            label={strings.hidePanel}
            onClick={() => void call("ui.panel.toggle", { open: false })}
          />
        )}
      </div>
      <div className="shrink-0 px-2 py-2">
        <button
          type="button"
          aria-keyshortcuts={modKeyShortcut("K")}
          onClick={() => void call("ui.switcher.open")}
          className={cn(
            "flex w-full items-center gap-2 rounded-sm border border-border bg-background px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
            focusRing,
          )}
        >
          <Search size={14} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">{strings.jumpShort}</span>
          <kbd aria-hidden="true" className="shrink-0 font-sans text-xs">
            {modKeyHint("K")}
          </kbd>
        </button>
      </div>
      <div className={cn("min-h-0 flex-1 overflow-y-auto mr-2 px-1 pb-2", scrollArea)}>
        {pinned.length > 0 ? (
          <Section section="pinned" title={strings.pinnedSection} collapsed={isCollapsed("pinned")}>
            <NavTree
              id={NAV_TREE_IDS.pinned}
              label={strings.pinnedSection}
              rows={pinned}
              onMenu={onPinnedMenu}
              onMovePin={onMovePin}
              inTrashLabel={strings.inTrash}
              inArchiveLabel={strings.inArchive}
              {...treeProps}
            />
          </Section>
        ) : null}
        {recent.length > 0 ? (
          <Section section="recent" title={strings.recentSection} collapsed={isCollapsed("recent")}>
            <NavTree
              id={NAV_TREE_IDS.recent}
              label={strings.recentSection}
              rows={recent}
              onMenu={onRowMenu}
              {...treeProps}
            />
          </Section>
        ) : null}
        <Section section="cards" title={strings.cardsSection} collapsed={isCollapsed("cards")}>
          <NavTree
            id={NAV_TREE_IDS.cards}
            label={strings.cardsSection}
            rows={cards}
            onMenu={onRowMenu}
            onToggle={onToggle}
            selection={selection ?? NO_SELECTION}
            onSelect={onSelect}
            onExtend={onExtend}
            {...treeProps}
          />
        </Section>
      </div>
    </nav>
  );
});

/**
 * A collapsible section (APG disclosure): a heading button controlling its tree (spec 05-shell
 * §2.3).
 */
function Section({
  section,
  title,
  collapsed,
  children,
}: {
  section: PanelSection;
  title: string;
  collapsed: boolean;
  children: ReactNode;
}) {
  const call = useUiCall();
  const headingId = useId();
  const treeId = NAV_TREE_IDS[section];
  return (
    <section aria-labelledby={headingId} className="mt-2 first:mt-0">
      <h2 id={headingId}>
        <button
          type="button"
          id={`${treeId}-heading`}
          aria-expanded={!collapsed}
          aria-controls={treeId}
          onClick={() => void call("ui.panel.setSection", { section, collapsed: !collapsed })}
          className={cn(navSectionHeading, focusRing)}
        >
          <ChevronDown
            size={12}
            aria-hidden="true"
            className={cn("shrink-0 transition-transform", collapsed && "-rotate-90")}
          />
          {title}
        </button>
      </h2>
      {collapsed ? <div id={treeId} role="tree" aria-label={title} hidden /> : children}
    </section>
  );
}
