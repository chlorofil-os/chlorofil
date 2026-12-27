/**
 * Layouts of the Web Components shell (spec 03-views §3, decisions 154, 156, 157, 168) in vanilla
 * DOM on shell-common's rules (`layouts.ts`, `selection.ts`), as the React shell draws them: a grid
 * of `<chlorofil-card size="thumbnail">` tiles with leaf cards as rows under it, list rows, a table
 * with inline cell editors, a board of lanes, a calendar month and a timeline; the bulk bar while
 * some of the items are selected; and a reference token's inline tile (`ctx.renderTile`). Every
 * change is a registry call with caller `ui`.
 */
import {
  type CardId,
  type CommandRegistry,
  DEFAULT_TILE_SPAN,
  type Disposable,
  type JsonValue,
  type LayoutSpec,
  onCardTypesChanged,
  resolveRef,
  selectNode,
  selectReadOnly,
  selectSummary,
  type Summary,
  summaryNow,
  BASE_BREAKPOINT,
  type ResolvedTile,
  type TileGrid,
  TRASH_TYPE,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";
import { cn } from "@/lib/cn";
import { binDetails, binFactText } from "@/shell-common/binFacts";
import {
  attachCanvas,
  canvasHandleAttrs,
  canvasItemAttrs,
  canvasItemStyle,
  canvasModel,
  canvasMovable,
  canvasOptions,
} from "@/shell-common/canvas";
import { CARD_MIME } from "@/shell-common/cardDrag";
import {
  boardLane,
  boardLaneCount,
  boardLanes as boardLanesClass,
  canvasFrame,
  canvasItem,
  canvasMoveHandle,
  bulkBar,
  bulkButton,
  calendarDate,
  calendarDay,
  calendarGrid,
  calendarItem,
  calendarMore,
  calendarWeekday,
  fieldCheckbox,
  fieldInput,
  fieldSelect,
  focusRing,
  inlineTile,
  inlineTileState,
  layoutFrame,
  layoutGroupHeading,
  layoutIconGrid,
  layoutIconSelected,
  layoutRow,
  layoutRows,
  layoutRowTitle,
  layoutTable,
  layoutTableRow,
  layoutTd,
  layoutTh,
  summaryBadge,
  summaryBadgeTone,
  binTileGrid,
  tabsLayoutFrame,
  tileGrid,
  tileGridPacking,
  timelineBar,
  timelineTrack,
} from "@/shell-common/classes";
import type { DragController } from "@/shell-common/dragController";
import { dockedKey } from "@/shell-common/dockController";
import { typeIconRef } from "@/shell-common/icons";
import { inlineTileText } from "@/shell-common/inlineTile";
import {
  boardLanes,
  calendarMonth,
  type CellEditor,
  cellCall,
  cellEditor,
  currentMonth,
  dropAllowed,
  dropCall,
  editorValue,
  type LayoutGroup,
  type LayoutItem,
  layoutOrder,
  layoutSource,
  layoutValue,
  nextTableSort,
  runLayoutCall,
  shiftMonth,
  type TableColumn,
  tableColumns,
  tableRows,
  type TableSort,
  textOf,
  timeline,
  todayOf,
  undatedText,
  valueText,
} from "@/shell-common/layouts";
import { bulkItems, inSelection, layoutItemAt, selectedText } from "@/shell-common/selection";
import { createSelectionController, selectionView } from "@/shell-common/selectionController";
import { fill, type ShellConfig } from "@/shell-common/strings";
import {
  type GridMeasure,
  gridFit,
  gridMeasureOf,
  gridPacking,
  gridStyleOf,
  TILE_BREAKPOINT_ATTR,
  tileGridFor,
  tileSpanIn,
  tileSpansIn,
} from "@/shell-common/tiles";
import { badgeOf } from "@/shell-common/typeEntries";
import type { CardActions } from "./actions";
import { h, iconElement, type IconResolver, refill, setAttrs } from "@/shell-common/dom";
import { contextMenuTriggers } from "./menu";
import { createTabsLayout, type TabsLayoutHandle } from "./tabsLayout";

/** What a layout needs of its card element. */
export interface LayoutHost {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly config: ShellConfig;
  readonly iconResolver: IconResolver | undefined;
  /** The card menu (spec 05-shell §3); none on a card used on its own. */
  readonly actions: CardActions | undefined;
  /** Drag controller for tile/tab reorder and drop targets; none on a standalone card. */
  readonly drag?: DragController | undefined;
  /**
   * A thumbnail tile of card `id` (`<chlorofil-card size="thumbnail">`); `span` sizes it (decision
   * 211), `tileGrid` is the grid it is in (its resize handle's; undefined = none).
   */
  readonly tile: (
    id: CardId,
  ) => HTMLElement & { span: ResolvedTile; tileGrid: TileGrid | undefined };
  /** The card's own grid of child tiles (leaf cards left out) into `el`. */
  readonly grid: (el: HTMLElement) => Disposable;
  /** Mounts card `id`'s thumbnail view into `box`; returns the unmount. */
  readonly thumbnail: (box: HTMLElement, id: CardId) => () => void;
  /** Mounts card `id`'s view at `size` into `box`; returns the unmount. */
  readonly view: (box: HTMLElement, id: CardId, size: "thumbnail" | "full") => () => void;
  /**
   * Card `id`'s icon cell (the child icon of a thumbnail) as an `icons` layout item (decision 209).
   */
  readonly icon: (id: CardId) => LayoutIconCell;
}

/** An icon cell of the `icons` layout: its element, its drag state's refresh and its unmount. */
export interface LayoutIconCell {
  readonly element: HTMLElement;
  readonly refresh: () => void;
  readonly dispose: () => void;
}

/**
 * A drawn icon cell and what it was drawn from: redrawn when the card, its summary or the dock
 * changes.
 */
interface IconEntry {
  readonly cell: LayoutIconCell;
  readonly node: unknown;
  readonly summary: Summary;
  readonly docked: string;
}

/** An element kept between draws, and what to run when it is dropped. */
interface Kept {
  readonly element: HTMLElement;
  readonly offs: readonly (() => void)[];
}

/** One list or leaf row and how to redraw it. */
interface Row {
  readonly element: HTMLElement;
  readonly update: (item: LayoutItem, selected: boolean, tabbable: boolean) => void;
  readonly dispose: () => void;
}

/** Moves `elements` into `parent` in order, touching only those out of place (focus stays). */
function place(parent: Element, elements: readonly Element[]): void {
  let at: ChildNode | null = parent.firstChild;
  for (const element of elements) {
    if (element === at) at = at.nextSibling;
    else parent.insertBefore(element, at);
  }
  while (at) {
    const next: ChildNode | null = at.nextSibling;
    at.remove();
    at = next;
  }
}

/** The summary badge element of `item` (spec 05-shell §4.11), or null. */
function badgeElement(item: LayoutItem): HTMLElement | null {
  const badge = badgeOf(item.read.summary);
  return badge
    ? h(
        "span",
        {
          "data-summary-badge": "",
          title: badge.text,
          class: cn(summaryBadge, summaryBadgeTone[badge.tone]),
        },
        badge.text,
      )
    : null;
}

/** The layout item element focused inside `root`, if any: its id. */
function focusedItem(root: HTMLElement): CardId | undefined {
  const active = (root.getRootNode() as Document | ShadowRoot).activeElement;
  if (!(active instanceof Element) || !root.contains(active)) return undefined;
  return active.closest("[data-layout-item]")?.getAttribute("data-layout-item") ?? undefined;
}

/**
 * Renders `spec` for the card `ownerId` into `el` (spec 03-views §3): what `ctx.mountLayout` does
 * in the Web Components shell. Redrawn on every change of the tree, the selection or the card
 * types; rows and tiles keep their elements, and the focused item keeps focus. A grid of the card's
 * own children is its own child grid, except the trash's: its items are not live children (decision
 * 188), so they are tiles of the layout.
 */
export function mountLayout(
  el: HTMLElement,
  ownerId: CardId,
  spec: LayoutSpec,
  host: LayoutHost,
): Disposable {
  const { store, registry, config, iconResolver, actions } = host;
  const { strings } = config;
  const query = spec.source !== "children";
  const options = spec.options;
  const isTabs = spec.layout === "tabs";
  const root = h("div", {
    "data-layout": spec.layout,
    "data-layout-owner": ownerId,
    "data-layout-tabs": isTabs ? "" : null,
    class: cn(layoutFrame, isTabs && tabsLayoutFrame),
  });
  const bar = h("div", {
    role: "toolbar",
    "aria-label": strings.bulkActions,
    "data-bulk-bar": "",
    class: bulkBar,
  });
  const body = h("div", { class: isTabs ? "flex min-h-0 flex-1 flex-col" : "flex flex-col gap-3" });
  root.append(body);
  el.append(root);
  const rows = new Map<CardId, Row>();
  const tiles = new Map<CardId, ReturnType<LayoutHost["tile"]>>();
  const binTiles = new Map<CardId, { readonly box: HTMLElement; readonly caption: HTMLElement }>();
  const icons = new Map<CardId, IconEntry>();
  let month = currentMonth(new Date(summaryNow()));
  let sort: TableSort | null = null;
  let grid: { readonly box: HTMLElement; readonly off: Disposable } | undefined;
  let tabsLayout: TabsLayoutHandle | undefined;
  let canvas:
    | {
        readonly frame: HTMLElement;
        readonly entries: Map<CardId, { readonly item: HTMLElement; readonly handle: HTMLElement }>;
        readonly off: () => void;
      }
    | undefined;
  let ordered: readonly CardId[] = [];
  let dragged: CardId | null = null;
  const kept = new Map<string, Kept>();
  const asked = new Set<string>();
  let drawing = false;
  const cellInputs = new WeakMap<HTMLElement, CellInput>();
  let bulkNow: ReadonlyMap<string, ReturnType<typeof bulkItems>[number]> = new Map();

  /**
   * The element drawn under `key`, made on its first draw and kept while each draw asks for it
   * again, so its focus, draft and mounted tiles stay (spec 03-views §1.2). `make` gets a function
   * registering what to run when it is dropped.
   */
  const keep = <T extends HTMLElement>(
    key: string,
    make: (onDrop: (off: () => void) => void) => T,
  ): T => {
    asked.add(key);
    const entry = kept.get(key);
    if (entry) return entry.element as T;
    const offs: (() => void)[] = [];
    const element = make((off) => offs.push(off));
    kept.set(key, { element, offs });
    return element;
  };

  const selection = createSelectionController({ store, registry });
  const selectionNow = () => selectionView(selection.snapshot(), ordered);
  const open = (id: CardId) => void registry.callTool("workspace.nav.focus", { cardId: id }, "ui");
  const itemEl = (id: CardId) =>
    root.querySelector<HTMLElement>(`[data-layout-item="${CSS.escape(id)}"]`);

  /**
   * Ctrl/Cmd-click toggles, Shift-click extends (spec 03-views §3.3, decision 201), on any item —
   * row, tile, board tile, calendar item, timeline bar — before the item sees the click.
   */
  const onSelectClick = (event: MouseEvent) => {
    if (!(event.ctrlKey || event.metaKey || event.shiftKey)) return;
    const id = layoutItemAt(event.composedPath(), root, ordered);
    if (id === undefined || !selection.press(ordered, id, event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  root.addEventListener("click", onSelectClick, { capture: true });

  /** ↑/↓ move, Shift+↑/↓ extend, Space toggles, Enter opens, Escape clears; true = handled. */
  const onItemKey = (event: KeyboardEvent, id: CardId): boolean => {
    if (event.target !== event.currentTarget) return false;
    const outcome = selection.key(ordered, id, event);
    if (outcome?.kind === "focus") itemEl(outcome.id)?.focus();
    else if (outcome?.kind === "open") open(id);
    return outcome !== undefined;
  };
  const wireItem = (element: HTMLElement, id: CardId) => {
    element.addEventListener("keydown", (event) => {
      if (onItemKey(event, id)) {
        event.preventDefault();
        event.stopPropagation();
      }
    });
    element.addEventListener("focus", (event) => {
      if (event.target === element) selection.setActive(id);
    });
    if (actions) {
      return contextMenuTriggers(element, (opener, at) =>
        actions.openMenu({ cardId: id, opener, trigger: "context", ...(at ? { at } : {}) }),
      );
    }
    return () => undefined;
  };

  /**
   * A list or leaf row: icon, title (Open), badge, a query match's location, a bin item's facts
   * (decision 198), summary line or a leaf's thumbnail view, `⋮` (bound as the row card's menu
   * button, the anchor of a `ui.cardMenu.open` no entry point asked for).
   */
  const makeRow = (id: CardId): Row => {
    const element = h("div", {
      role: "option",
      "data-layout-item": id,
      "data-query-item": query ? id : null,
      "data-chlorofil-card": id,
    });
    const icon = h("span", { class: "mt-0.5 flex shrink-0 text-muted-foreground" });
    const title = h("button", { type: "button", tabindex: -1, class: layoutRowTitle });
    title.addEventListener("click", (event) => {
      event.stopPropagation();
      open(id);
    });
    const badge = h("span", { class: "contents" });
    const location = h("p", { class: "truncate text-xs text-muted-foreground" });
    const facts = h("p", {
      "data-bin-facts": "",
      class: "truncate text-xs text-muted-foreground",
    });
    const line = h("p", { class: "line-clamp-2 break-words text-xs text-muted-foreground" });
    const view = h("div", { class: "flex min-h-0 flex-col text-sm" });
    const menu = actions
      ? h(
          "button",
          {
            type: "button",
            tabindex: -1,
            "aria-label": strings.cardActions,
            class: cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent",
              focusRing,
            ),
          },
          iconElement({ name: "ellipsis-vertical" }, iconResolver, 14),
        )
      : null;
    menu?.addEventListener("click", (event) => {
      event.stopPropagation();
      actions?.openMenu({ cardId: id, opener: element, trigger: "context" });
    });
    const head = h("div", { class: "flex min-w-0 items-center gap-2" }, title, badge);
    const content = h("div", { class: "flex min-w-0 flex-1 flex-col gap-1" }, head);
    element.append(icon, content, ...(menu ? [menu] : []));
    const off = wireItem(element, id);
    const unbindMenu = menu && actions ? actions.bindMenuButton(id, menu) : undefined;
    let stopView: (() => void) | undefined;
    let drawnIcon = "";
    return {
      element,
      update: (item, selected, tabbable) => {
        setAttrs(element, {
          "aria-selected": String(selected),
          "data-leaf": item.leaf,
          tabindex: tabbable ? 0 : -1,
          class: layoutRow(selected),
        });
        const ref = JSON.stringify(typeIconRef(item.node));
        if (ref !== drawnIcon) {
          drawnIcon = ref;
          icon.replaceChildren(iconElement(typeIconRef(item.node), iconResolver, 16));
        }
        title.textContent = item.read.meta.title;
        badge.replaceChildren(...[badgeElement(item)].filter((b) => b !== null));
        location.textContent = query ? item.read.location : "";
        const factsText = item.bin ? binDetails(strings, item.bin.item, item.bin.archive) : "";
        facts.textContent = factsText;
        facts.title = factsText;
        const text = item.read.summary.text ?? item.read.summary.status?.label ?? "";
        line.textContent = item.leaf ? "" : text;
        place(content, [
          head,
          ...(query && item.read.location ? [location] : []),
          ...(factsText ? [facts] : []),
          ...(!item.leaf && text ? [line] : []),
          ...(item.leaf ? [view] : []),
        ]);
        if (item.leaf && !stopView) stopView = host.thumbnail(view, id);
        if (!item.leaf && stopView) {
          stopView();
          stopView = undefined;
        }
      },
      dispose: () => {
        off();
        unbindMenu?.();
        stopView?.();
      },
    };
  };

  /** The rows of `items` in the listbox of `group`, keeping each row's element. */
  const listbox = (
    items: readonly LayoutItem[],
    state: WorkspaceState,
    used: Set<CardId>,
    group = "",
  ) => {
    const box = keep(`list:${group}`, () =>
      h("div", { role: "listbox", "aria-multiselectable": "true", class: layoutRows }),
    );
    box.setAttribute("aria-label", selectNode(state.tree, ownerId)?.title ?? "");
    const { selected, active: tab } = selectionNow();
    const elements = items.map((item) => {
      let row = rows.get(item.id);
      if (!row) {
        row = makeRow(item.id);
        rows.set(item.id, row);
      }
      used.add(item.id);
      row.update(item, selected.includes(item.id), tab === item.id);
      return row.element;
    });
    place(box, elements);
    return box;
  };

  const tileOf = (id: CardId) => {
    let tile = tiles.get(id);
    if (!tile) {
      tile = host.tile(id);
      tiles.set(id, tile);
    }
    return tile;
  };

  /**
   * A bin item's tile with its facts as a caption under it, the full text its tooltip (decision
   * 198).
   */
  const binTileOf = (item: LayoutItem) => {
    let entry = binTiles.get(item.id);
    if (!entry) {
      entry = {
        box: h("div", { "data-bin-tile": item.id, class: "flex min-w-0 flex-col gap-1" }),
        caption: h("p", {
          "data-bin-facts": "",
          class: "truncate px-1 text-xs text-muted-foreground",
        }),
      };
      binTiles.set(item.id, entry);
    }
    const text = item.bin ? binDetails(strings, item.bin.item, item.bin.archive) : "";
    entry.caption.textContent = text;
    entry.caption.title = text;
    place(entry.box, [tileOf(item.id), ...(text ? [entry.caption] : [])]);
    return entry.box;
  };

  /**
   * The `grid` layout: tiles (the card's own grid for its children; a bin's items captioned with
   * their facts), leaf rows under them.
   */
  const drawGrid = (
    state: WorkspaceState,
    items: readonly LayoutItem[],
    used: Set<CardId>,
    own: boolean,
    group: string,
  ) => {
    const parts: Element[] = [];
    if (own) {
      if (!grid) {
        const box = h("div");
        grid = { box, off: host.grid(box) };
      }
      parts.push(grid.box);
    } else {
      const tileItems = items.filter((i) => !i.leaf);
      if (tileItems.length > 0) {
        const bins = tileItems.some((i) => i.bin);
        const packing = gridPacking(config.tiles, options);
        const box = keep(`grid:${group}`, () => h("div", { "data-tile-grid": "" }));
        setAttrs(box, {
          "data-packing": packing,
          "data-fit": gridFit(config.tiles, options),
          class: bins ? binTileGrid : cn(tileGrid, tileGridPacking[packing]),
        });
        for (const [name, value] of Object.entries(gridStyleOf(options))) {
          box.style.setProperty(name, value);
        }
        if (config.tiles.breakpoints.length > 0) {
          box.setAttribute(TILE_BREAKPOINT_ATTR, measured?.breakpoint ?? BASE_BREAKPOINT);
        }
        const tileGridSpec = tileGridFor(spec.layout, options, false, measured?.breakpoint);
        const spanItems = tileItems.filter((i) => !i.bin);
        const spans = new Map(
          tileSpansIn(
            spanItems.map((i) => i.node),
            config.tiles,
            tileGridSpec,
            measured?.columns,
          ).map((span, n) => [spanItems[n]?.id, span]),
        );
        place(
          box,
          tileItems.map((i) => {
            used.add(i.id);
            if (i.bin) {
              tileOf(i.id).span = DEFAULT_TILE_SPAN;
              tileOf(i.id).tileGrid = undefined;
              return binTileOf(i);
            }
            const tile = tileOf(i.id);
            tile.span = spans.get(i.id) ?? DEFAULT_TILE_SPAN;
            tile.tileGrid = tileGridSpec;
            return tile;
          }),
        );
        parts.push(box);
      }
    }
    const leaves = items.filter((i) => i.leaf);
    if (leaves.length > 0) parts.push(listbox(leaves, state, used, group));
    return parts;
  };

  /**
   * The `canvas` layout (decisions 254–256): each tile in its frame at its cell, with its move
   * handle where it can be moved (shell-common `canvas.ts`), the frames kept by card; leaf rows
   * under it.
   */
  const drawCanvas = (state: WorkspaceState, items: readonly LayoutItem[], used: Set<CardId>) => {
    if (!canvas) {
      const frame = h("div", { "data-canvas": "", "data-tile-grid": "", class: canvasFrame });
      canvas = { frame, entries: new Map(), off: attachCanvas(frame, { registry, strings }) };
    }
    const { frame, entries } = canvas;
    const model = canvasModel(
      items.filter((i) => !i.leaf).map((i) => i.node),
      config.tiles,
      canvasOptions(state, ownerId, spec),
    );
    for (const [name, value] of Object.entries(model.style)) frame.style.setProperty(name, value);
    place(
      frame,
      model.tiles.map(({ node, placement }) => {
        used.add(node.id);
        let entry = entries.get(node.id);
        if (!entry) {
          entry = {
            item: h("div", { class: canvasItem }),
            handle: h("button", { class: canvasMoveHandle }),
          };
          entries.set(node.id, entry);
        }
        setAttrs(entry.item, { "data-canvas-auto": null, ...canvasItemAttrs(placement) });
        for (const [name, value] of Object.entries(canvasItemStyle(placement))) {
          entry.item.style.setProperty(name, value);
        }
        setAttrs(entry.handle, canvasHandleAttrs(strings, node.title, placement));
        const tile = tileOf(node.id);
        tile.span = placement.span;
        tile.tileGrid = model.grid;
        place(entry.item, canvasMovable(registry, node.id) ? [tile, entry.handle] : [tile]);
        return entry.item;
      }),
    );
    for (const id of [...entries.keys()]) if (!used.has(id)) entries.delete(id);
    const leaves = items.filter((i) => i.leaf);
    return leaves.length > 0 ? [frame, listbox(leaves, state, used)] : [frame];
  };

  /**
   * The `icons` layout (decision 209): every item an icon cell, its Open button the layout item
   * (`data-layout-item`, so `draw` focuses it again and a reveal finds it), kept while its card,
   * summary and the docked card are unchanged.
   */
  const drawIcons = (
    state: WorkspaceState,
    items: readonly LayoutItem[],
    used: Set<CardId>,
    group: string,
  ) => {
    const box = keep(`icons:${group}`, () =>
      h("div", { "data-layout-icons": "", class: layoutIconGrid }),
    );
    const docked = dockedKey(state);
    place(
      box,
      items.map((item) => {
        used.add(item.id);
        const summary = selectSummary(state.tree, item.id);
        let entry = icons.get(item.id);
        if (
          entry &&
          (entry.node !== item.node || entry.summary !== summary || entry.docked !== docked)
        ) {
          entry.cell.dispose();
          entry = undefined;
        }
        if (entry) entry.cell.refresh();
        else {
          entry = { cell: host.icon(item.id), node: item.node, summary, docked };
          icons.set(item.id, entry);
          entry.cell.element.classList.add(...layoutIconSelected.split(" "));
          entry.cell.element.querySelector("button")?.setAttribute("data-layout-item", item.id);
        }
        setAttrs(entry.cell.element, {
          "data-selected": inSelection(state, item.id) ? "true" : null,
        });
        return entry.cell.element;
      }),
    );
    return [box];
  };

  const groupsOf = (
    state: WorkspaceState,
    groups: readonly LayoutGroup[],
    render: (items: readonly LayoutItem[], group: string) => Element[],
  ): Element[] =>
    options?.group
      ? groups.map((g) => {
          const section = keep(`group:${g.key}`, () =>
            h("section", { "data-layout-group": g.key, class: "flex flex-col gap-2" }),
          );
          const heading = keep(`heading:${g.key}`, () => h("h3", { class: layoutGroupHeading }));
          heading.textContent = valueText(state, g.value) || "—";
          place(section, [heading, ...render(g.items, g.key)]);
          return section;
        })
      : render(
          groups.flatMap((g) => g.items),
          "",
        );

  /** The header cell of column `c`: its button sorts the table by it. */
  const headCell = (c: TableColumn, group: string) => {
    const dir = sort?.key === c.key ? sort.dir : undefined;
    const button = keep(`sort:${group}:${c.key}`, () => {
      const made = h("button", {
        type: "button",
        "data-column": c.key,
        class: cn("inline-flex items-center gap-1 rounded-sm", focusRing),
      });
      made.addEventListener("click", () => {
        sort = nextTableSort(sort, c.key);
        draw();
      });
      return made;
    });
    refill(
      button,
      c.label,
      dir
        ? iconElement({ name: dir === "asc" ? "arrow-up" : "arrow-down" }, iconResolver, 12)
        : null,
    );
    const cell = keep(`th:${group}:${c.key}`, () =>
      h("th", { scope: "col", class: layoutTh }, button),
    );
    cell.setAttribute(
      "aria-sort",
      dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none",
    );
    return cell;
  };

  /** What cell `key` of `item` shows: its title, its bin fact, an inline editor or its text. */
  const cellContent = (
    state: WorkspaceState,
    item: LayoutItem,
    c: TableColumn,
    readOnly: boolean,
    key: string,
  ): HTMLElement => {
    if (c.bin) {
      return h("span", { class: "text-sm" }, item.bin ? binFactText(item.bin.item, c.bin) : "");
    }
    const { ref } = c.column;
    if ("meta" in ref && ref.meta === "title") {
      const title = keep(`title:${key}`, () => {
        const made = h("button", { type: "button", tabindex: -1, class: layoutRowTitle });
        made.addEventListener("click", (event) => {
          event.stopPropagation();
          open(item.id);
        });
        return made;
      });
      title.textContent = item.read.meta.title;
      const line = keep(`titleLine:${key}`, () =>
        h("span", { class: "flex min-w-0 items-center gap-2" }),
      );
      place(
        line,
        [title, badgeElement(item)].filter((e) => e !== null),
      );
      return line;
    }
    const value = layoutValue(state, item, ref);
    const editor = cellEditor(registry, state, item, c.column, readOnly);
    if (!editor) return h("span", { class: "text-sm" }, valueText(state, value));
    const editorKey = `editor:${key}:${JSON.stringify([editor.kind, editor.options ?? []])}`;
    const input = keep(editorKey, () => {
      const made = cellInput(editor, () => drawing);
      cellInputs.set(made.element, made);
      return made.element;
    });
    cellInputs.get(input)?.update({
      value,
      label: fill(strings.layoutEditCell, { column: c.label, title: item.read.meta.title }),
      onCommit: (next) => void runLayoutCall(registry, strings, cellCall(editor, item, next)),
    });
    return input;
  };

  /** The `table` layout (spec 03-views §3.1, §3.2). */
  const drawTable = (
    state: WorkspaceState,
    items: readonly LayoutItem[],
    all: readonly LayoutItem[],
    group: string,
  ) => {
    const columns = tableColumns(state, all, options, strings, !query);
    const shown = tableRows(state, items, columns, sort);
    const { selected, active: tab } = selectionNow();
    const head = keep(`head:${group}`, () => h("tr"));
    place(
      head,
      columns.map((c) => headCell(c, group)),
    );
    const rowsBody = keep(`tbody:${group}`, () => h("tbody"));
    place(
      rowsBody,
      shown.map((item) => {
        const readOnly = selectReadOnly(state, item.id);
        const isSelected = selected.includes(item.id);
        const rowKey = `${group}:${item.id}`;
        const tr = keep(`tr:${rowKey}`, (onDrop) => {
          const made = h("tr", { "data-layout-item": item.id, "data-chlorofil-card": item.id });
          onDrop(wireItem(made, item.id));
          return made;
        });
        setAttrs(tr, {
          "aria-selected": String(isSelected),
          tabindex: tab === item.id ? 0 : -1,
          class: layoutTableRow(isSelected),
        });
        place(
          tr,
          columns.map((c) => {
            const key = `${rowKey}:${c.key}`;
            const td = keep(`td:${key}`, () =>
              h("td", { "data-cell": c.key, "data-bin-fact": c.bin ?? null, class: layoutTd }),
            );
            place(td, [cellContent(state, item, c, readOnly, key)]);
            return td;
          }),
        );
        return tr;
      }),
    );
    const table = keep(`table:${group}`, () =>
      h(
        "table",
        {
          role: "grid",
          "aria-multiselectable": "true",
          "data-layout-table": "",
          class: layoutTable,
        },
        h("thead", {}, head),
        rowsBody,
      ),
    );
    table.setAttribute("aria-label", selectNode(state.tree, ownerId)?.title ?? "");
    return table;
  };

  /** A lane or day as a drop target calling `dropAction` with `value` (spec 03-views §3.2). */
  const dropTarget = (target: HTMLElement, value: JsonValue) => {
    const idOf = (event: DragEvent): CardId | null => {
      if (dragged !== null) return dragged;
      const data = event.dataTransfer?.getData(CARD_MIME);
      return data === undefined || data === "" ? null : data;
    };
    target.addEventListener(
      "dragover",
      (event) => {
        const id = idOf(event);
        if (!id) return;
        event.stopPropagation();
        if (dropAllowed(registry, store.getState(), id, options, value)) {
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
          target.setAttribute("data-drop", "true");
        } else if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
      },
      { capture: true },
    );
    target.addEventListener("dragleave", (event) => {
      if (!(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) {
        target.removeAttribute("data-drop");
      }
    });
    target.addEventListener(
      "drop",
      (event) => {
        const id = idOf(event);
        dragged = null;
        target.removeAttribute("data-drop");
        if (!id) return;
        event.preventDefault();
        event.stopPropagation();
        const node = selectNode(store.getState().tree, id);
        const call = node && dropCall({ id, node }, options, value);
        if (call) void runLayoutCall(registry, strings, call);
      },
      { capture: true },
    );
  };

  /** The `board` layout: a lane per value, the tiles in it (spec 03-views §3.1). */
  const drawBoard = (state: WorkspaceState, items: readonly LayoutItem[], used: Set<CardId>) => {
    const board = keep("board", () => {
      const made = h("div", { "data-layout-board": "", class: boardLanesClass });
      made.addEventListener(
        "dragstart",
        (event) => {
          const item =
            event.target instanceof Element ? event.target.closest("[data-layout-item]") : null;
          dragged = item?.getAttribute("data-layout-item") ?? dragged;
        },
        { capture: true },
      );
      made.addEventListener("dragend", () => (dragged = null), { capture: true });
      return made;
    });
    const boardGrid = tileGridFor("board", options);
    const lanes = boardLanes(state, items, options, strings).map((lane) => {
      const section = keep(`lane:${lane.key}`, () => {
        const made = h("section", { "data-lane": lane.key, class: boardLane });
        dropTarget(made, lane.value);
        return made;
      });
      section.setAttribute("aria-label", lane.label);
      const heading = keep(`laneHeading:${lane.key}`, () =>
        h("h3", { class: "flex items-center gap-2 text-sm font-semibold text-foreground" }),
      );
      refill(
        heading,
        h("span", { class: "min-w-0 truncate" }, lane.label),
        h("span", { "data-lane-count": "", class: boardLaneCount }, String(lane.items.length)),
      );
      const laneTiles = lane.items.map((item) => {
        used.add(item.id);
        const tile = tileOf(item.id);
        tile.span = { cols: 1, rows: tileSpanIn(item.node, config.tiles, boardGrid, 1).rows };
        tile.tileGrid = undefined;
        const box = keep(`laneItem:${item.id}`, () => h("div", { "data-layout-item": item.id }));
        place(box, [tile]);
        return box;
      });
      place(section, [heading, ...laneTiles]);
      return section;
    });
    place(board, lanes);
    return board;
  };

  /**
   * The `calendar` layout: the weekday header row, then the month, each card on its day, three a
   * day then "+N more", today's date filled (spec 03-views §3.1).
   */
  const drawCalendar = (state: WorkspaceState, items: readonly LayoutItem[]) => {
    const { selected } = selectionNow();
    const view = calendarMonth(
      state,
      items,
      options?.date,
      month,
      undefined,
      todayOf(new Date(summaryNow())),
    );
    const step = (by: -1 | 1) =>
      keep(`month:${by}`, () => {
        const button = h(
          "button",
          {
            type: "button",
            "aria-label": by < 0 ? strings.layoutPrevMonth : strings.layoutNextMonth,
            class: cn("rounded-sm p-1.5", focusRing),
          },
          iconElement({ name: by < 0 ? "chevron-left" : "chevron-right" }, iconResolver, 16),
        );
        button.addEventListener("click", () => {
          month = shiftMonth(month, by);
          draw();
        });
        return button;
      });
    const heading = keep("monthLabel", () =>
      h("h3", { class: "min-w-40 text-center text-sm font-semibold text-foreground" }),
    );
    heading.textContent = view.label;
    const nav = keep("monthNav", () => h("div", { class: "flex items-center gap-2" }));
    place(nav, [step(-1), heading, step(1)]);
    const gridEl = h(
      "div",
      { role: "grid", "aria-label": view.label, class: calendarGrid },
      h(
        "div",
        { role: "row", class: "contents" },
        ...view.weekdays.map((name) =>
          h("div", { role: "columnheader", class: calendarWeekday }, name),
        ),
      ),
    );
    for (const week of view.weeks) {
      const row = h("div", { role: "row", class: "contents" });
      for (const day of week) {
        const cell = h(
          "div",
          {
            role: "gridcell",
            "data-day": day.day,
            "data-out": day.inMonth ? null : "true",
            "data-today": day.today ? "true" : null,
            "aria-current": day.today ? "date" : null,
            class: calendarDay,
          },
          h("span", { class: calendarDate(day.today) }, String(day.date)),
        );
        for (const item of day.shown) {
          const button = h(
            "button",
            {
              type: "button",
              draggable: "true",
              "data-layout-item": item.id,
              "data-chlorofil-card": item.id,
              "data-selected": selected.includes(item.id) ? "true" : null,
              class: calendarItem,
            },
            iconElement(typeIconRef(item.node), iconResolver, 12),
            h("span", { class: "min-w-0 truncate" }, item.read.meta.title),
          );
          button.addEventListener("dragstart", (event) => {
            dragged = item.id;
            event.dataTransfer?.setData(CARD_MIME, item.id);
          });
          button.addEventListener("dragend", () => (dragged = null));
          button.addEventListener("click", () => open(item.id));
          cell.append(button);
        }
        if (day.more > 0) {
          cell.append(
            h(
              "span",
              { "data-day-more": "", class: calendarMore },
              fill(strings.moreCards, { n: day.more }),
            ),
          );
        }
        dropTarget(cell, day.day);
        row.append(cell);
      }
      gridEl.append(row);
    }
    const undated = undatedText(strings, view.undated);
    const calendar = keep("calendar", () => h("div", { class: "flex flex-col gap-2" }));
    calendar.setAttribute("data-layout-calendar", month);
    place(calendar, [
      nav,
      gridEl,
      ...(undated ? [h("p", { class: "text-xs text-muted-foreground" }, undated)] : []),
    ]);
    return calendar;
  };

  /** The `timeline` layout: a bar per card from its start to its end (spec 03-views §3.1). */
  const drawTimeline = (state: WorkspaceState, items: readonly LayoutItem[]) => {
    const { selected } = selectionNow();
    const line = timeline(state, items, options?.start, options?.end);
    const undated = undatedText(strings, line.undated);
    return h(
      "div",
      { "data-layout-timeline": "", class: "flex flex-col gap-1" },
      line.bars.length > 0
        ? h(
            "div",
            { class: "flex justify-between text-[11px] text-muted-foreground" },
            h("span", {}, line.from),
            h("span", {}, line.to),
          )
        : null,
      ...line.bars.map((bar) => {
        const button = h(
          "button",
          {
            type: "button",
            "data-layout-item": bar.item.id,
            "data-chlorofil-card": bar.item.id,
            "data-start": bar.start,
            "data-end": bar.end,
            "data-selected": selected.includes(bar.item.id) ? "true" : null,
            title: `${bar.start} – ${bar.end}`,
            class: timelineBar,
          },
          h("span", { class: "truncate" }, bar.item.read.meta.title),
        );
        button.style.left = `${bar.left}%`;
        button.style.width = `${bar.width}%`;
        button.addEventListener("click", () => open(bar.item.id));
        return h(
          "div",
          { class: "flex items-center gap-3" },
          h("span", { class: "w-40 shrink-0 truncate text-sm" }, bar.item.read.meta.title),
          h("div", { class: timelineTrack }, button),
        );
      }),
      undated ? h("p", { class: "text-xs text-muted-foreground" }, undated) : null,
    );
  };

  /**
   * The bulk bar (spec 03-views §3.3): the count and the bulk items, while some items are selected.
   */
  const drawBar = (state: WorkspaceState) => {
    const ids = selectionNow().selected;
    if (ids.length === 0) {
      bar.remove();
      bar.replaceChildren();
      return;
    }
    if (!bar.isConnected) root.prepend(bar);
    const items = bulkItems(registry, strings, state, ids, {
      openPicker: (request) => {
        if (request.mode === "link") return;
        const tool = request.mode === "copy" ? "ui.copyPicker.open" : "ui.movePicker.open";
        const many = request.cardIds && request.cardIds.length > 1;
        void registry.callTool(
          tool,
          { cardId: request.cardId, ...(many ? { cardIds: [...(request.cardIds ?? [])] } : {}) },
          "ui",
        );
      },
    });
    const count = keep("bulkCount", () =>
      h("span", { role: "status", "aria-live": "polite", class: "font-medium" }),
    );
    const text = selectedText(strings, ids.length);
    if (count.textContent !== text) count.textContent = text;
    bulkNow = new Map(items.map((item) => [item.key, item]));
    place(bar, [
      count,
      ...items.map((item) => {
        const button = keep(`bulk:${item.key}`, () => {
          const made = h("button", { type: "button", "data-bulk": item.key, class: bulkButton });
          made.addEventListener("click", () => {
            const now = bulkNow.get(item.key);
            if (now?.disabledReason === null) now.onSelect();
          });
          return made;
        });
        setAttrs(button, {
          "aria-disabled": item.disabledReason !== null ? "true" : null,
          title: item.disabledReason,
          "aria-description": item.disabledReason,
        });
        refill(
          button,
          iconElement(
            typeof item.icon === "string" ? { name: item.icon } : item.icon,
            iconResolver,
            14,
          ),
          item.label,
        );
        return button;
      }),
    ]);
  };

  const draw = () => {
    const state = store.getState();
    const source = layoutSource(state, ownerId, spec);
    ordered = layoutOrder(state, source, spec, strings, sort);
    root.setAttribute("data-layout-count", String(source.items.length));
    const focused = focusedItem(root);
    const active = activeIn(root);
    drawing = true;
    asked.clear();
    const used = new Set<CardId>();
    let parts: Element[];
    switch (spec.layout) {
      case "grid":
        parts = groupsOf(state, source.groups, (items, group) =>
          drawGrid(
            state,
            items,
            used,
            !query && !options?.group && selectNode(state.tree, ownerId)?.type !== TRASH_TYPE,
            group,
          ),
        );
        break;
      case "icons":
        parts = groupsOf(state, source.groups, (items, group) =>
          drawIcons(state, items, used, group),
        );
        break;
      case "list":
        parts = groupsOf(state, source.groups, (items, group) => [
          listbox(items, state, used, group),
        ]);
        break;
      case "table":
        parts = groupsOf(state, source.groups, (items, group) => [
          drawTable(state, items, source.items, group),
        ]);
        break;
      case "board":
        parts = [drawBoard(state, source.items, used)];
        break;
      case "calendar":
        parts = [drawCalendar(state, source.items)];
        break;
      case "timeline":
        parts = [drawTimeline(state, source.items)];
        break;
      case "canvas":
        parts = drawCanvas(state, source.items, used);
        break;
      case "tabs":
        tabsLayout ??= createTabsLayout({ ownerId, spec, host });
        tabsLayout.draw(state);
        parts = [tabsLayout.element];
        break;
    }
    place(body, parts);
    for (const [id, row] of rows) {
      if (used.has(id)) continue;
      row.dispose();
      rows.delete(id);
    }
    for (const id of [...tiles.keys()]) if (!used.has(id)) tiles.delete(id);
    for (const id of [...binTiles.keys()]) if (!used.has(id)) binTiles.delete(id);
    for (const [id, entry] of icons) {
      if (used.has(id)) continue;
      entry.cell.dispose();
      icons.delete(id);
    }
    drawBar(state);
    for (const [key, entry] of kept) {
      if (asked.has(key)) continue;
      for (const off of entry.offs) off();
      kept.delete(key);
    }
    drawing = false;
    if (active && active !== activeIn(root) && root.contains(active)) {
      active.focus({ preventScroll: true });
    }
    if (focused !== undefined) {
      const again = itemEl(focused);
      if (again && again !== focusedItemElement(root)) again.focus({ preventScroll: true });
    }
  };

  let measured: GridMeasure | undefined;
  const sizes = new ResizeObserver(() => {
    const box = body.querySelector<HTMLElement>(
      ":scope > [data-tile-grid], section > [data-tile-grid]",
    );
    const now = box ? gridMeasureOf(box, config.tiles) : undefined;
    if (now?.columns === measured?.columns && now?.breakpoint === measured?.breakpoint) return;
    measured = now;
    draw();
  });
  sizes.observe(root);

  let seen: readonly unknown[] = [];
  const onChange = (state: WorkspaceState) => {
    const next = [state.tree, state.ui.selection, state.sync?.access, state.tick];
    if (next.every((value, i) => value === seen[i])) return;
    seen = next;
    draw();
  };
  const stopSelection = selection.start();
  onChange(store.getState());
  const off = store.subscribe(onChange);
  const offTypes = onCardTypesChanged(draw);
  return {
    unmount: () => {
      off();
      stopSelection();
      offTypes();
      sizes.disconnect();
      for (const entry of kept.values()) for (const stop of entry.offs) stop();
      for (const row of rows.values()) row.dispose();
      for (const entry of icons.values()) entry.cell.dispose();
      tabsLayout?.dispose();
      canvas?.off();
      grid?.off.unmount();
      root.remove();
    },
  };
}

/** The focused element inside `root`, if any. */
function activeIn(root: HTMLElement): HTMLElement | null {
  const active = (root.getRootNode() as Document | ShadowRoot).activeElement;
  return active instanceof HTMLElement && root.contains(active) ? active : null;
}

/** The element of the focused layout item inside `root`, if any. */
function focusedItemElement(root: HTMLElement): Element | null {
  return activeIn(root)?.closest("[data-layout-item]") ?? null;
}

/** What a cell's editor shows, and what commits its value. */
interface CellShown {
  readonly value: JsonValue | undefined;
  readonly label: string;
  readonly onCommit: (value: JsonValue | undefined) => void;
}

/** A table cell's inline editor and how to redraw it. */
interface CellInput {
  readonly element: HTMLElement;
  readonly update: (shown: CellShown) => void;
}

/**
 * A table cell's inline editor (spec 03-views §3.2): commits a changed value only. An update keeps
 * the draft being typed; a blur while `drawing` (the layout moving the cell) does not commit it.
 */
function cellInput(editor: CellEditor, drawing: () => boolean): CellInput {
  let now: CellShown = { value: undefined, label: "", onCommit: () => undefined };
  const commit = (raw: string | boolean) => {
    const next = editorValue(editor, raw);
    if (textOf(next) !== textOf(now.value)) now.onCommit(next);
  };
  const stop = (event: Event) => event.stopPropagation();
  const updater = (element: HTMLElement, show: () => void) => (shown: CellShown) => {
    now = shown;
    element.setAttribute("aria-label", shown.label);
    show();
  };
  if (editor.kind === "boolean") {
    const box = h("input", { type: "checkbox", class: fieldCheckbox });
    const show = () => (box.checked = now.value === true);
    box.addEventListener("click", stop);
    box.addEventListener("change", () => {
      commit(box.checked);
      show();
    });
    return { element: box, update: updater(box, show) };
  }
  if (editor.kind === "select") {
    const none = h("option", { value: "" }, "—");
    const select = h(
      "select",
      { class: cn(fieldSelect, "w-36") },
      ...(editor.options ?? []).map((option) =>
        h("option", { value: textOf(option) }, textOf(option)),
      ),
    );
    const show = () => {
      const shown = textOf(now.value);
      if (shown !== "") none.remove();
      else if (!none.isConnected) select.prepend(none);
      select.value = shown;
    };
    select.addEventListener("click", stop);
    select.addEventListener("keydown", stop);
    select.addEventListener("change", () => {
      commit(select.value);
      show();
    });
    return { element: select, update: updater(select, show) };
  }
  const input = h("input", {
    type: editor.kind === "number" ? "number" : "text",
    class: cn(fieldInput, "w-36"),
  });
  let dirty = false;
  const show = () => {
    const shown = textOf(now.value);
    if (!dirty && input.value !== shown) input.value = shown;
  };
  const finish = () => {
    if (!dirty) return;
    dirty = false;
    commit(input.value);
    show();
  };
  input.addEventListener("click", stop);
  input.addEventListener("input", () => (dirty = true));
  input.addEventListener("blur", () => {
    if (!drawing()) finish();
  });
  input.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Enter") finish();
    if (event.key === "Escape") {
      dirty = false;
      show();
    }
  });
  return { element: input, update: updater(input, show) };
}

/**
 * A reference token's inline tile (spec 03-views §1.6, decision 168), what `ctx.renderTile`
 * renders: the target's type icon and live title in a shell frame, a button focusing it; a target
 * in a bin, gone or without a grant shows that state. Redrawn while the store changes.
 */
export function inlineTileInto(
  el: HTMLElement,
  id: CardId,
  host: Pick<LayoutHost, "store" | "registry" | "config" | "iconResolver">,
): Disposable {
  const { store, registry, config, iconResolver } = host;
  const box = h("span", { class: "inline" });
  el.append(box);
  let last: unknown;
  const draw = () => {
    const state = store.getState();
    const read = resolveRef(state, { ref: id });
    const node = selectNode(state.tree, id);
    if (read === last) return;
    last = read;
    if (read.state !== "ok" || !node) {
      box.replaceChildren(
        h(
          "span",
          { "data-inline-tile": id, "data-ref-state": read.state, class: inlineTileState },
          inlineTileText(config.strings, read),
        ),
      );
      return;
    }
    const button = h(
      "button",
      {
        type: "button",
        "data-chlorofil-card": id,
        "data-inline-tile": id,
        "data-ref-state": "ok",
        class: inlineTile,
      },
      iconElement(typeIconRef(node), iconResolver, 12, "text-muted-foreground"),
      h("span", { class: "min-w-0 truncate" }, read.card.meta.title),
    );
    button.addEventListener(
      "click",
      () => void registry.callTool("workspace.nav.focus", { cardId: id }, "ui"),
    );
    box.replaceChildren(button);
  };
  draw();
  const off = store.subscribe(draw);
  return {
    unmount: () => {
      off();
      box.remove();
    },
  };
}
