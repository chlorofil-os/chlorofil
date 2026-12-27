/**
 * `<chlorofil-card card-id="…">` (spec 09-architecture §5): one card of a given store in its own
 * shadow root, in vanilla DOM on core: frame, header with the toolbar, the view container and the
 * mounted view (spec 03-views §1, shell-common/viewMount.ts). `size="full"` (default) is the
 * full-size frame: title bar (type icon, number, editable H1, the UUID line under it with
 * `chrome.cardIdLine`, toolbar [Add] | [Share, ⋮] | [Zoom out], spec 05-shell §4.1) over the full
 * view; a view that asks for the grid of child thumbnails (`ctx.mountChildGrid`) gets one
 * `<chlorofil-card size="thumbnail">` per child. With `stage` the frame is the page's `<main>`
 * (spec 05-shell §6.1) and the type's recommended actions show with the view
 * (elements/recommended.ts); when its `card-id` changes the body plays the zoom animation (spec
 * 02-card-types §1 "Motion") and the grid's first render mounts the tiles that fit plus one row,
 * the rest after the paint (spec 05-shell §10). `size="thumbnail"` is the tile (spec 02-card-types
 * §1, decision 181): one bar (icon, number, editable title, rollup count, [Add] | [⋮] | [Open])
 * over the thumbnail view with the shell's child icons (`ctx.mountChildIcons`, at most 6, spec
 * 05-shell §10); no footer. Open and Zoom out run as a zoom view transition
 * (shell-common/zoomTransition.ts). The full title bar has the slots `leading` and `trailing`, and
 * the frame `banner` under it, for a shell's controls. Every change is a registry call with caller
 * `ui` (spec 07-commands §4). Properties: `store` and `commands` (required when used on its own),
 * `iconResolver` (spec 09-architecture §5), `config` (wording and chrome, spec 05-shell §1.2),
 * `titles` (the rename targets, shared within a workspace), `inbound` (default true: the card
 * handles inbound card events, spec 09-architecture §6; `<chlorofil-workspace>` turns it off, as
 * its root handles them), `actions` (what the card asks of its workspace's shell,
 * elements/actions.ts: the card menu `⋮` and its context-menu entry points — right-click,
 * Shift+F10, long-press on a tile, an icon tile or the stage or dock title bar, spec 05-shell §3 —
 * and Plus's reveal, spec 05-shell §4.2; a card used on its own has none, so no `⋮`, and Plus and
 * Share call their tools directly), `drag` (the workspace's drag state: tiles become drag sources
 * and drop targets, the body a drop target, spec 03-views §4; absent = no drag and drop) and
 * `bridges` (`ctx.app` for iframe types and `ctx.assistant` for assistant types, spec 02-card-types
 * §5, 08-assistant §1). A tile draws at its `span` (decision 211; its grid sets it, the host
 * carrying `--chlorofil-tile-cols` and `-rows`) and, in a grid that lets it be resized (`tileGrid`,
 * set by its grid), shows the corner resize handle (shell-common/tileResize.ts, spec 05-shell
 * §1.6). The attribute `dock` makes the full frame the dock's (spec 05-shell §1.4): an `<aside>`
 * titled by an H2, Undock in place of Zoom out, its children in the dock's grid, placed and sized
 * by `dockPlace`, with the slot `resize` for its resize handle. The tile of the
 * docked card is a placeholder (dimmed, "Docked", activating it switches to the dock), never a
 * second live view or a drag source. The full frame's body has the slot `overlay` (the dock below
 * 1024px). A full view's `ctx.confirm` and `ctx.pick` show the shell's confirmation dialog and menu
 * in this card's frame (spec 03-views §1.7); `ctx.holdPage` holds through `bridges.hold` (the
 * workspace's page holds, spec 05-shell §1.5), a no-op without.
 */
import {
  CARD_ATTR,
  type CardNode,
  type CardView,
  type CommandRegistry,
  type ConfirmOptions,
  type ContextBySize,
  type ContextHost,
  type Disposable,
  DOCK_ATTR,
  DOCK_POSITION_ATTR,
  DOCK_TYPE,
  type ErrorInfo,
  type FullContext,
  childPreviewOf,
  type ChildPreview,
  type IconContext,
  type IconRef,
  isLeafType,
  type JsonObject,
  type LayoutSpec,
  type Lazy,
  type PickOptions,
  type PickValue,
  liveChildren,
  messageOf,
  onCardTypesChanged,
  selectCapabilities,
  selectChildren,
  selectDisplayNumber,
  selectDockSlot,
  selectNode,
  selectPath,
  selectRowChildren,
  selectSummary,
  type Summary,
  DEFAULT_TILE_SPAN,
  type ResolvedTile,
  sameResolvedTile,
  type TileGrid,
  type TileBox,
  type TileSpan,
  tileSizeClass,
  type WorkspaceStore,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { createInboundEvents } from "@/core/browser/inbound";
import { cn } from "@/lib/cn";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";
import type { DragController } from "@/shell-common/dragController";
import type { DropAxis } from "@/shell-common/drop";
import type { CardActions } from "./actions";
import { contextMenuTriggers, openListMenu, openOnArrows, openPopupMenu } from "./menu";
import { confirmDialog, dialogId, textButton } from "@/shell-common/dialog";
import { recommendedSlots } from "./recommended";
import {
  badge,
  badgeTone,
  cardIconBox,
  cardToolbar,
  cardIconButton,
  cardIconCell,
  dragSourceFaded,
  cardIconClamp,
  cardIconGrid,
  cardIconMore,
  cardIconText,
  childDangerRing,
  childNestRing,
  dangerRing,
  dockBody,
  dockFrame,
  dockGrid,
  dockPlacement,
  dockTabsBody,
  focusRing,
  stageBody,
  stageFrame,
  summaryBadge,
  summaryBadgeTone,
  tile,
  tileBody,
  tileCount,
  tileGrid,
  tileHeader,
  tileNumber,
  tileTitle,
  dockedTileTitle,
  tileFrame,
  tileShapeFrame,
  tileGridItem,
  tileGridPacking,
  stageBar,
  tileResizeHandle,
  trashRing,
  zoomMotion,
} from "@/shell-common/classes";
import {
  type AddEntry,
  addChoices,
  addEntries,
  openArgs,
  openRefusal,
  templateChoices,
  toolbarModel,
  toolReason,
} from "@/shell-common/controls";
import { dockedKey } from "@/shell-common/dockController";
import { addFromFile } from "@/shell-common/files";
import {
  foldIconGrid,
  iconGridFit,
  iconGridStyleOf,
  typeIconRef,
  UNKNOWN_TYPE_ICON,
} from "@/shell-common/icons";
import {
  firstPaintTiles,
  firstRenderTiles,
  focusStageHeading,
  STAGE_HEADING_ID,
  tileSelector,
} from "@/shell-common/stageHeading";
import {
  createStageController,
  type StageController,
  type StagePage,
  stageZoom,
} from "@/shell-common/stageController";
import {
  gridFit,
  gridPacking,
  gridStyleOf,
  observeGridMeasure,
  tileGridFor,
  tileShapeAttrsOf,
  tileSpanCell,
  tileSpansIn,
  tileSpanStyleOf,
  type ValueCell,
  valueCell,
} from "@/shell-common/tiles";
import { attachTileResize, TILE_RESIZE_ATTR } from "@/shell-common/tileResize";
import { createTileResizeController } from "@/shell-common/tileResizeController";
import { installTooltips } from "@/shell-common/tooltips";
import { inSelection } from "@/shell-common/selection";
import { ZOOM_SWAP_ATTR, zoomCaptures } from "@/shell-common/zoomTransition";
import {
  counted,
  fill,
  iconTooltip,
  type ShellConfig,
  shellConfigOf,
  showsCardId,
  showsCardIdLine,
  shownNumber,
  typeLabel,
} from "@/shell-common/strings";
import { badgeOf, toolbarEntries } from "@/shell-common/typeEntries";
import {
  confirmShown,
  createPromptSlot,
  pickKey,
  pickLabelOf,
  selectedPickKey,
} from "@/shell-common/viewPrompts";
import {
  type HostSize,
  iconViewOf,
  loadedView,
  loadView,
  mountCardView,
  reportViewError,
  type SizedView,
  type ViewSource,
  viewSourceOf,
} from "@/shell-common/viewMount";
import { invalidDataView } from "@/shell-common/invalidData";
import {
  FOCUS_KEY_ATTR,
  h,
  iconButton,
  iconElement,
  type IconButtonHandle,
  type IconResolver,
  keepFocus,
  type Placed,
  placed,
  reconcile,
  setAttrs,
  refill,
  toolbarDivider,
  type Child,
} from "@/shell-common/dom";
import { type DropHighlight, dropInto, tileDrag } from "./drag";
import { previewBody, previewRow } from "./preview";
import { fieldsFormInto } from "./fields";
import { ElementBase } from "./elementBase";
import { inlineTileInto, type LayoutIconCell, mountLayout } from "./layout";
import { adoptShellStyles, shellStyled } from "./styles";
import { EditableTitle, NO_TITLE_TARGETS, type TitleTargets } from "./title";

export const CARD_TAG = "chlorofil-card";

/**
 * Dispatched (bubbling, composed) by a card whose view failed and shows the render failure (spec
 * 09-architecture §5 `onError`): `detail` is the error with the card, type and size.
 * `<chlorofil-workspace>` turns it into its `error` event.
 */
export const VIEW_ERROR_EVENT = "chlorofil-view-error";

/** The view box: fills the frame's body; the view container gets the same classes. */
const VIEW_BOX = "flex min-h-0 flex-1 flex-col";

/** The icon tile's view box: the shell's default icon, or the type's icon view container. */
const ICON_VIEW_BOX = "flex w-full flex-col items-center gap-1.5";

/** An icon view gets no child grid or icons; the context's mounts are never called. */
const NO_CHILDREN: Disposable = { unmount: () => undefined };

/** The dock frame's H2 (spec 05-shell §1.4), in the docked card's own shadow root. */
const DOCK_HEADING_ID = "chlorofil-dock-heading";

/**
 * `ctx.app`, `ctx.assistant` and `ctx.activity` for the views a card mounts (spec 02-card-types §5,
 * 08-assistant §1, decision 187).
 */
export interface ViewBridges {
  readonly app?: ContextHost["app"];
  readonly assistant?: ContextHost["assistant"];
  readonly activity?: ContextHost["activity"];
  /** `ctx.blobs` (decision 164), while the mount has a backend. */
  readonly blobs?: ContextHost["blobs"];
  /** `ctx.holdPage` (spec 05-shell §1.5): the workspace's page holds. */
  readonly hold?: ContextHost["hold"];
}

/** Where the dock's frame sits (`dockPlacement`) and its CSS size: the height `below`, else the width. */
export interface DockPlace {
  readonly at: keyof typeof dockPlacement;
  readonly size: string;
}

/** The parts a card's title bar updates on every store change. */
interface Chrome {
  readonly icon: HTMLElement;
  readonly badge: HTMLElement;
  /** The summary `badge` after the number (spec 05-shell §4.11). */
  readonly summaryBadge: HTMLElement;
  /** The type's toolbar entries and their divider (spec 05-shell §4.11). */
  readonly entries: HTMLElement;
  readonly entriesGroup: readonly Placed[];
  readonly title: EditableTitle;
  readonly add: IconButtonHandle;
  readonly addGroup: readonly Placed[];
  /** Share (full only) and `⋮` (with `actions`); their group is left out when both are. */
  readonly share?: IconButtonHandle & { readonly place: Placed };
  readonly menu?: IconButtonHandle;
  readonly middleGroup: readonly Placed[];
  readonly last: IconButtonHandle;
  readonly lastGroup: readonly Placed[];
  /** A tile's bar: the number is the subtle one, and the rollup count shows (decision 181). */
  readonly tile?: { readonly count: HTMLElement; readonly titleId: string };
  readonly uuid?: HTMLElement;
  /** The dock frame: `last` is Undock, always shown. */
  readonly docked?: boolean;
}

/**
 * Runs `change`, then resolves once `ready()` holds (at most 10 tasks) and one task later: the
 * views the new stage mounts (framework roots that render in a task of their own) are in place
 * before a zoom view transition captures it.
 */
async function settled(
  change: () => void | Promise<void>,
  ready: () => unknown = () => true,
): Promise<void> {
  await change();
  const task = () => new Promise((resolve) => setTimeout(resolve, 0));
  for (let i = 0; i < 10 && !ready(); i++) await task();
  await task();
}

export class ChlorofilCard extends ElementBase {
  static readonly observedAttributes = ["card-id", "size", "stage", "dock", "dock-card-id"];

  /**
   * Teardowns running now: a tile disconnected inside one (a zoom, a card redrawn) leaves with its
   * card, so it holds no exit copy (decision 197).
   */
  static #tearing = 0;

  readonly #root: ShadowRoot;
  #store: WorkspaceStore | undefined;
  #commands: CommandRegistry | undefined;
  #iconResolver: IconResolver | undefined;
  #config: ShellConfig = shellConfigOf();
  #titles: TitleTargets = NO_TITLE_TARGETS;
  #inbound = true;
  #actions: CardActions | undefined;
  #drag: DragController | undefined;
  #bridges: ViewBridges = {};
  /** The stage's controller the shell gave (`stageController`), else its own (`#stageControl`). */
  #stageController: StageController | undefined;
  #ownStageController: StageController | undefined;
  #span: ResolvedTile = DEFAULT_TILE_SPAN;
  #tileGrid: TileGrid | undefined;
  #dockPlace: DockPlace | undefined;
  /** Redraws the tile's resize handle (shown, its value) while the tile is rendered. */
  #syncResize: (() => void) | null = null;
  /** The span for the tile's view (`ctx.tile`, decision 215), kept in step with `#span`. */
  #spanCell = tileSpanCell(DEFAULT_TILE_SPAN);
  #frame: HTMLElement | null = null;
  #grids = new Set<Map<string, ChlorofilCard>>();
  #stops: (() => void)[] = [];
  #refreshQueued = false;
  /**
   * The stage's previous `card-id` until its next full frame plays the zoom (spec 02-card-types §1
   * "Motion").
   */
  #zoomFrom: string | null = null;
  /**
   * The card a zoom left, until the stage's grid has capped its first render (spec 05-shell §10).
   */
  #gridLeft: string | null = null;
  /**
   * The stage's frame holder, kept across re-renders: the scope of the zoom's view transition,
   * which must stay connected while the frame inside it is replaced.
   */
  #scope: HTMLElement | null = null;
  /**
   * The stage's title bar, one node kept across re-renders and refilled (`#titleBar`): a zoom in
   * carries it as its own layer that swaps old card for new at 15% (decision 226), which needs the
   * same element, with a layout box, before and after the scoped transition's update.
   */
  #stageBar: HTMLElement | null = null;
  /** Stops the card move motion in this card's shadow root (decision 190). */
  #stopMotion: (() => void) | null = null;

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: "open" });
    const names = ["store", "commands", "iconResolver", "config", "titles", "inbound", "actions"];
    for (const name of [...names, "drag", "bridges", "stageController"]) {
      if (!Object.hasOwn(this, name)) continue;
      const value: unknown = Reflect.get(this, name);
      Reflect.deleteProperty(this, name);
      Reflect.set(this, name, value);
    }
  }

  get store(): WorkspaceStore | undefined {
    return this.#store;
  }
  set store(store: WorkspaceStore | undefined) {
    this.#store = store;
    this.#ownStageController = undefined;
    this.#refresh();
  }

  /** The command registry every change goes through (spec 07-commands). */
  get commands(): CommandRegistry | undefined {
    return this.#commands;
  }
  set commands(commands: CommandRegistry | undefined) {
    this.#commands = commands;
    this.#ownStageController = undefined;
    this.#refresh();
  }

  get iconResolver(): IconResolver | undefined {
    return this.#iconResolver;
  }
  set iconResolver(resolver: IconResolver | undefined) {
    this.#iconResolver = resolver;
    this.#refresh();
  }

  get config(): ShellConfig {
    return this.#config;
  }
  set config(config: ShellConfig) {
    this.#config = config;
    this.#refresh();
  }

  get titles(): TitleTargets {
    return this.#titles;
  }
  set titles(titles: TitleTargets) {
    this.#titles = titles;
    this.#refresh();
  }

  get inbound(): boolean {
    return this.#inbound;
  }
  set inbound(inbound: boolean) {
    this.#inbound = inbound;
    this.#refresh();
  }

  /** What the card asks of its workspace's shell (elements/actions.ts); none on its own. */
  get actions(): CardActions | undefined {
    return this.#actions;
  }
  set actions(actions: CardActions | undefined) {
    this.#actions = actions;
    this.#refresh();
  }

  /** The workspace's drag state (spec 03-views §4); undefined = no drag and drop. */
  get drag(): DragController | undefined {
    return this.#drag;
  }
  set drag(drag: DragController | undefined) {
    this.#drag = drag;
    this.#refresh();
  }

  /** `ctx.app` and `ctx.assistant` for the views this card and its tiles mount. */
  get bridges(): ViewBridges {
    return this.#bridges;
  }
  set bridges(bridges: ViewBridges) {
    this.#bridges = bridges;
    this.#refresh();
  }

  /**
   * A tile: its span in its grid (decision 211), carried on the host as `--chlorofil-tile-cols` and
   * `-rows`, its shape and breakpoint (decisions 257, 260); a new size class or shape redraws the
   * tile (a focused resize handle keeps focus).
   */
  get span(): ResolvedTile {
    return this.#span;
  }
  set span(span: ResolvedTile) {
    if (sameResolvedTile(span, this.#span)) return;
    const redraw =
      tileSizeClass(span) !== tileSizeClass(this.#span) ||
      (span.shape ?? "rect") !== (this.#span.shape ?? "rect") ||
      span.breakpoint !== this.#span.breakpoint;
    this.#span = span;
    this.#applySpan();
    if (redraw) {
      const refocus = this.#root.activeElement?.hasAttribute(TILE_RESIZE_ATTR) === true;
      this.#refresh();
      if (refocus) this.#root.querySelector<HTMLElement>(`[${TILE_RESIZE_ATTR}]`)?.focus();
    } else {
      this.#root.querySelector("[data-tile-span]")?.setAttribute("data-tile-span", spanText(span));
      this.#syncResize?.();
    }
  }

  /**
   * A tile: the grid it is in (`tileGridFor`; its grid sets it), for its resize handle (spec
   * 05-shell §1.6); undefined = no handle (a board lane, a bin).
   */
  get tileGrid(): TileGrid | undefined {
    return this.#tileGrid;
  }
  set tileGrid(grid: TileGrid | undefined) {
    const now = this.#tileGrid;
    if (
      now === grid ||
      (now &&
        now.layout === grid?.layout &&
        now.options === grid.options &&
        !!now.docked === !!grid.docked &&
        now.breakpoint === grid.breakpoint)
    ) {
      return;
    }
    this.#tileGrid = grid;
    this.#syncResize?.();
  }

  /**
   * Puts the span on the host's style (`tileSpanStyleOf`); a shaped tile's host takes no pointer
   * events, so only the shape is hit (decision 258).
   */
  #applySpan(): void {
    for (const [name, value] of Object.entries(tileSpanStyleOf(this.#span))) {
      this.style.setProperty(name, value);
    }
    this.classList.toggle("pointer-events-none", (this.#span.shape ?? "rect") !== "rect");
    this.#spanCell.set(this.#span);
  }

  /** The dock (attribute `dock`): where its frame sits and its size (spec 05-shell §1.4). */
  get dockPlace(): DockPlace | undefined {
    return this.#dockPlace;
  }
  set dockPlace(place: DockPlace | undefined) {
    this.#dockPlace = place;
    this.#placeDock();
  }

  /** Puts `dockPlace` on the dock's frame, keeping the classes a drag over it shows. */
  #placeDock(): void {
    const frame = this.#frame;
    const place = this.#dockPlace;
    if (!frame || !place || !this.hasAttribute("dock")) return;
    frame.classList.remove(...Object.values(dockPlacement).flatMap((names) => names.split(" ")));
    frame.classList.add(...dockPlacement[place.at].split(" "));
    frame.style.width = place.at === "below" ? "" : place.size;
    frame.style.height = place.at === "below" ? place.size : "";
  }

  /**
   * The dock's motion is its frame's (`#render`): its host has no box (elements/dock.ts).
   */
  connectedCallback(): void {
    this.#render();
    if (!this.hasAttribute("dock")) this.#stopMotion ??= this.#motion(this);
  }

  /** The card move motion of this card's shadow root (decision 190), measured against `box`. */
  #motion(box: HTMLElement): () => void {
    return cardMotion(this.#root, {
      box,
      scope: () => this.getAttribute("dock-card-id") ?? this.getAttribute("card-id") ?? "",
    });
  }

  /**
   * An atomic move (`moveBefore`: a zoom's parked tile, `#parkZoomCaptures`) keeps the tile as
   * drawn.
   */
  connectedMoveCallback(): void {
    return;
  }

  disconnectedCallback(): void {
    if (ChlorofilCard.#tearing === 0 && this.getAttribute("size") === "thumbnail") {
      holdExit(this);
    }
    this.#stopMotion?.();
    this.#stopMotion = null;
    this.#teardown();
  }

  attributeChangedCallback(name: string, previous: string | null, next: string | null): void {
    if (previous === next) return;
    if (name === "dock-card-id") {
      if (this.#frame && this.hasAttribute("dock")) {
        setAttrs(this.#frame, { [DOCK_ATTR]: next });
      }
      return;
    }
    if (name === "card-id" && previous !== null && this.hasAttribute("stage")) {
      this.#zoomFrom = previous;
    }
    this.#refresh();
  }

  /** Keyboard focus to the full frame's H1 (spec 05-shell §2.1). */
  focusHeading(): void {
    focusStageHeading(this.#root);
  }

  /**
   * Keyboard focus to the tile of child `id` in this card's grid, or with `icon` (another id) to
   * that card's icon inside the tile, or to `id`'s cell in an `icons` layout (decision 209); false
   * when there is no such tile, icon or cell.
   */
  focusTile(id: string, icon: string = id): boolean {
    for (const tiles of this.#grids) {
      const tile = tiles.get(id);
      if (tile) return icon === id ? tile.focusFrame() : tile.focusIcon(icon);
    }
    const cell = this.#layoutIconOf(id);
    cell?.focus();
    return !!cell;
  }

  /** The Open button of card `id`'s cell in this card's `icons` layout (decision 209), or null. */
  #layoutIconOf(id: string): HTMLElement | null {
    return this.#root.querySelector<HTMLElement>(`[data-layout-icons] ${tileSelector(id, "icon")}`);
  }

  /** Keyboard focus to this card's frame (a tile: the zoom-out target, spec 05-shell §2.1). */
  focusFrame(): boolean {
    this.#frame?.focus();
    return !!this.#frame;
  }

  /**
   * The stage: its page for the stage controller (shell-common/stageController.ts). The stage end
   * of a zoom is the stage body; the tile of a card is the one on its path, in a grid or as an
   * `icons` layout cell (decision 209); a zoom is a view transition scoped to the frame holder (a
   * document transition does not see names inside shadow trees); a change has rendered once the
   * views the new stage mounts are in place (`settled`).
   */
  get stagePage(): StagePage {
    return {
      stage: () => this.#zoomEnd(),
      tile: (cardId) => {
        const tree = this.#store?.getState().tree;
        if (!tree) return null;
        const path = new Set(selectPath(tree, cardId).map((node) => node.id));
        for (const tiles of this.#grids) {
          for (const [tileId, found] of tiles) if (path.has(tileId)) return found;
        }
        for (const pathId of path) {
          const cell = this.#layoutIconOf(pathId)?.parentElement;
          if (cell) return cell;
        }
        return null;
      },
      scope: () => this.#scope,
      apply: (change, { landed }) => settled(change, landed),
    };
  }

  /**
   * The stage's controller (shell-common/stageController.ts), which Open and Zoom out of this
   * card and its tiles go through: the workspace shell's; a stage card on its own makes one from
   * its store and commands.
   */
  get stageController(): StageController | undefined {
    return this.#stageController;
  }
  set stageController(controller: StageController | undefined) {
    this.#stageController = controller;
  }

  /**
   * The frame of child `id`'s tile in this card's grid, or its `icons` layout cell's button, or
   * null.
   */
  tileElement(id: string): HTMLElement | null {
    for (const tiles of this.#grids) {
      const tile = tiles.get(id);
      if (tile) return tile.#frame;
    }
    return this.#layoutIconOf(id);
  }

  /**
   * Keyboard focus to the child icon of card `id` in this tile (spec 05-shell §2.1); false when
   * none.
   */
  focusIcon(id: string): boolean {
    const icon = this.#root.querySelector<HTMLElement>(tileSelector(id, "icon"));
    icon?.focus();
    return !!icon;
  }

  #refresh(): void {
    if (!this.isConnected) return;
    this.#teardown();
    this.#render();
  }

  /** `#refresh` in a microtask, once, for a change seen inside a store notification. */
  #queueRefresh(): void {
    if (this.#refreshQueued) return;
    this.#refreshQueued = true;
    queueMicrotask(() => {
      this.#refreshQueued = false;
      this.#refresh();
    });
  }

  /** The size class this tile draws at (`tileSizeClass` of its span). */
  #tileSize() {
    return tileSizeClass(this.#span);
  }

  #teardown(): void {
    ChlorofilCard.#tearing++;
    try {
      const scope = this.#scope;
      const kept = !!scope && this.hasAttribute("stage") && scope.parentNode === this.#root;
      if (kept) this.#parkZoomCaptures(scope);
      for (const stop of this.#stops.splice(0)) stop();
      this.#frame = null;
      this.#grids.clear();
      if (scope && kept) {
        scope.replaceChildren(...scope.querySelectorAll(":scope > [data-zoom-park]"));
        this.#root.replaceChildren(scope);
      } else {
        this.#scope = null;
        this.#root.replaceChildren();
      }
    } finally {
      ChlorofilCard.#tearing--;
    }
  }

  /**
   * Moves each scoped zoom's old-state element in `scope` whose capture is not done yet
   * (shell-common/zoomTransition.ts `zoomCaptures`: the tile or stage body zoomed from) into an
   * invisible, inert box the teardown keeps, so the redraw does not take its layout box away and
   * abort the transition; the box goes once the capture is done. The move is atomic
   * (`moveBefore`, where the browser has it): a parked tile is not redrawn; nothing parked plays a
   * keyframe animation. Runs inside a teardown: a tile moved or removed here holds no exit copy.
   */
  #parkZoomCaptures(scope: HTMLElement): void {
    for (const { el, done } of zoomCaptures(scope)) {
      if (el.parentElement?.hasAttribute("data-zoom-park")) continue;
      const park = h("div", {
        "data-zoom-park": "",
        "aria-hidden": "true",
        class:
          "pointer-events-none invisible absolute left-0 top-0 h-0 w-0 overflow-hidden [&_*]:!animate-none",
      });
      park.inert = true;
      scope.append(park);
      const move: unknown = Reflect.get(park, "moveBefore");
      if (typeof move === "function") move.call(park, el, null);
      else park.append(el);
      void done.then(() => {
        ChlorofilCard.#tearing++;
        try {
          park.remove();
        } finally {
          ChlorofilCard.#tearing--;
        }
      });
    }
  }

  /** Where the frame goes: the stage's kept scope (created once), else the shadow root. */
  #frameParent(): ParentNode {
    if (!this.hasAttribute("stage")) return this.#root;
    if (!this.#scope) {
      this.#scope = h("div", { class: "flex min-h-0 min-w-0 flex-1 flex-col" });
      this.#root.append(this.#scope);
    }
    return this.#scope;
  }

  #render(): void {
    const id = this.getAttribute("card-id");
    const store = this.#store;
    const registry = this.#commands;
    if (!id || !store || !registry || this.#frame) return;
    const size: HostSize = this.getAttribute("size") === "thumbnail" ? "thumbnail" : "full";
    const node = selectNode(store.getState().tree, id);
    if (!node) return;
    const isDocked = () => selectDockSlot(store.getState(), id) !== undefined;
    const placeholder = size === "thumbnail" && isDocked();
    if (size === "thumbnail") this.#watchDocked(placeholder);
    if (placeholder) {
      this.#placeholder(id);
      return;
    }
    const parts = size === "full" ? this.#fullFrame(id) : this.#thumbnailFrame(id);
    const { frame, chrome, box } = parts;
    const { recommended } = parts;
    this.#frame = frame;
    this.#placeDock();
    this.#stops.push(
      adoptShellStyles(this.#root, frame, this.#config.cardStyleSheets),
      installTooltips({ host: frame, styled: shellStyled }),
    );
    this.#frameParent().append(frame);
    if (this.hasAttribute("dock")) this.#stops.push(this.#motion(frame));
    this.#stops.push(this.#titles.bind(id, chrome.title));
    if (this.#inbound) this.#stops.push(createInboundEvents(frame, registry));

    const dragging = parts.drop?.();
    if (dragging) this.#stops.push(dragging.dispose);

    let mounted: unknown;
    let stopView = (): void => undefined;
    const update = () => {
      const state = store.getState();
      const current = selectNode(state.tree, id);
      if (!current) return;
      dragging?.refresh();
      if (size === "thumbnail")
        setAttrs(frame, { "data-selected": inSelection(state, id) ? "true" : null });
      this.#updateChrome(chrome, current, selectCapabilities(state, id)?.canRename ?? false);
      parts.resize?.sync();
      recommended?.sync();
      const source = viewSourceOf(current, size, this.#config.strings);
      const key = source.kind === "view" ? source.lazy : source.kind === "invalid" ? source.def : 0;
      if (key === mounted) return;
      mounted = key;
      stopView();
      stopView = this.#mountView(
        id,
        current,
        size,
        source,
        box,
        recommended?.setContext,
        size === "thumbnail" ? this.#spanCell : undefined,
      );
    };
    update();
    this.#stops.push(store.subscribe(update), onCardTypesChanged(update), () => stopView());
  }

  /**
   * The full-size frame (spec 02-card-types §1 "Full"): title bar, banner slot, body with the view
   * box and the `overlay` slot. The stage's body is a drop target that appends to the card (the
   * trash's soft-deletes); the dock's (attribute `dock`) appends too, with the frame's ring (spec
   * 03-views §4).
   */
  #fullFrame(id: string) {
    const { strings } = this.#config;
    const resolver = this.#iconResolver;
    const stage = this.hasAttribute("stage");
    const docked = this.hasAttribute("dock");
    const dockPosition = docked
      ? this.getAttribute("dock") === "bottom"
        ? "bottom"
        : "side"
      : null;
    const below = dockPosition === "bottom";
    const dockCardId = this.getAttribute("dock-card-id") ?? id;
    const headingId = docked ? DOCK_HEADING_ID : STAGE_HEADING_ID;
    const frame = h(docked ? "aside" : stage ? "main" : "article", {
      "data-chlorofil-card": id,
      [DOCK_ATTR]: docked ? dockCardId : null,
      [DOCK_POSITION_ATTR]: dockPosition,
      "aria-labelledby": headingId,
      class: docked ? dockFrame : stageFrame,
    });
    if (docked) frame.append(h("slot", { name: "resize" }));
    const title = new EditableTitle({
      className: "text-2xl font-semibold",
      label: strings.titleLabel,
      hint: strings.clickToRename,
      onChange: (next) => this.#call("workspace.card.rename", { cardId: id, title: next }),
    });
    const icon = h("span", { class: "flex shrink-0" });
    const number = h("span", { "data-card-number": "", class: cn(badge, badgeTone.default) });
    const uuid = h("span", {
      "data-card-uuid": "",
      class: "min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground",
    });
    const copy = iconButton(
      {
        icon: "copy",
        label: strings.copyId,
        size: "xs",
        className: "shrink-0",
        onClick: () => void copyText(id),
      },
      resolver,
    );
    const add = this.#addButton(id, "sm");
    const typed = h("div", { class: "flex items-center gap-0.5" });
    const entriesGroup = [placed(typed), placed(toolbarDivider(false))];
    const leadBadge = h("span", { class: "contents" });
    const share: IconButtonHandle = iconButton(
      {
        icon: "share-2",
        label: strings.share,
        onClick: () => this.#share(id, share),
      },
      resolver,
    );
    const menu = this.#menuButton(id, "sm");
    const last = iconButton(
      docked
        ? {
            icon: below ? "panel-bottom-close" : "panel-right-close",
            label: strings.undock,
            onClick: () => this.#call("ui.card.undock", below ? { position: "bottom" } : {}),
          }
        : {
            icon: "minimize-2",
            label: strings.zoomOut,
            onClick: () => this.#stageControl()?.zoomOut(),
          },
      resolver,
    );
    const addGroup = [placed(add.element), placed(toolbarDivider(false))];
    const sharePlace = placed(share.element);
    const middleBox = { class: "flex items-center gap-0.5" };
    const middleGroup = [placed(h("div", middleBox, sharePlace.node(), menu?.element))];
    const lastGroup = [placed(toolbarDivider(false)), placed(last.element)];
    const uuidLine = h(
      "div",
      { class: "flex min-w-0 items-center gap-1 [&[hidden]]:hidden" },
      uuid,
      copy.element,
    );
    const header = this.#titleBar(
      stage && !docked,
      stageBar(docked),
      h("slot", { name: "leading" }),
      h("div", { class: "flex shrink-0 items-center gap-2" }, icon, number, leadBadge),
      h(
        "div",
        { "data-title-column": "", class: docked ? "min-w-0 flex-1" : "min-w-32 flex-[1_1_8rem]" },
        h(
          docked ? "h2" : "h1",
          { id: headingId, tabindex: -1, class: "min-w-0 focus:outline-none" },
          title.element,
        ),
        uuidLine,
      ),
      this.#toolbar(false, ...addGroup, ...entriesGroup, ...middleGroup, ...lastGroup),
      h("slot", { name: "trailing" }),
    );
    const actions = this.#actions;
    if (actions && (stage || docked)) {
      this.#stops.push(
        contextMenuTriggers(header, (opener, at) =>
          actions.openMenu({ cardId: id, opener, trigger: "context", ...(at ? { at } : {}) }),
        ),
      );
    }
    const box = h("div", { class: VIEW_BOX });
    const wrap = h("div", { class: "flex min-h-0 flex-1 flex-col" });
    const recommended =
      stage && this.#store && this.#commands
        ? recommendedSlots(
            {
              store: this.#store,
              registry: this.#commands,
              strings,
              iconResolver: resolver,
              focusHeading: () => this.focusHeading(),
            },
            id,
            (empty) => {
              wrap.className = cn("flex min-h-0 flex-1 flex-col", empty && "justify-center");
              box.className = empty ? "flex min-h-0 flex-col" : VIEW_BOX;
            },
          )
        : undefined;
    if (recommended) wrap.append(recommended.before, box, recommended.after);
    else wrap.append(box);
    const left = stage ? this.#zoomFrom : null;
    this.#zoomFrom = null;
    this.#gridLeft = left;
    const tree = this.#store?.getState().tree;
    const ownerNode = tree ? selectNode(tree, id) : undefined;
    const zoom = left !== null && tree ? stageZoom(tree, id, left) : null;
    const body = h(
      "div",
      docked
        ? { class: ownerNode?.type === DOCK_TYPE ? dockTabsBody : dockBody }
        : { class: cn(stageBody, zoom && zoomMotion[zoom]), "data-stage-body": "" },
      wrap,
    );
    const area = h(
      "div",
      { class: "relative flex min-h-0 flex-1 flex-col" },
      h("slot", { name: "overlay" }),
      body,
    );
    frame.append(header, h("slot", { name: "banner" }), area);
    const chrome: Chrome = {
      icon,
      badge: number,
      summaryBadge: leadBadge,
      entries: typed,
      entriesGroup,
      title,
      add,
      addGroup,
      share: { ...share, place: sharePlace },
      ...(menu ? { menu } : {}),
      middleGroup,
      last,
      lastGroup,
      uuid,
      docked,
    };
    const tint = this.#config.strings.dropToTrash;
    const where: DropHighlight = docked
      ? { ring: frame, trash: frame, trashClasses: dangerRing, tint: area, tintLabel: tint }
      : { ring: null, trash: area, trashClasses: dangerRing, tint: area, tintLabel: tint };
    const drag = this.#drag;
    const drop = drag
      ? () => {
          const off = dropInto(drag, body, id, docked ? "dock" : "stage", where);
          return { refresh: () => undefined, dispose: off };
        }
      : undefined;
    return { frame, chrome, box, recommended, drop, resize: undefined };
  }

  /**
   * A full frame's title bar with `children`: the stage's (`kept`) is `#stageBar`, created once,
   * marked `data-zoom-swap="stage-bar"` (shell-common/zoomTransition.ts `ZOOM_SWAP_ATTR`) and
   * refilled in place; any other a new `<header>`.
   */
  #titleBar(kept: boolean, className: string, ...children: Child[]): HTMLElement {
    if (!kept) return h("header", { class: className }, ...children);
    this.#stageBar ??= h("header", { [ZOOM_SWAP_ATTR]: "stage-bar" });
    const bar = this.#stageBar;
    bar.className = className;
    refill(bar, ...children);
    return bar;
  }

  /**
   * The tile (spec 02-card-types §1 "Thumbnail", decision 181): one bar (icon, number, title,
   * rollup count, toolbar) over the view body, sized by its span. A drop target and, while the card
   * may move or copy, a drag source (spec 03-views §4).
   */
  #thumbnailFrame(id: string) {
    const { strings } = this.#config;
    const tileSize = this.#tileSize();
    const titleId = dialogId("tile-title");
    const frame = h("article", {
      "data-chlorofil-card": id,
      "aria-labelledby": titleId,
      tabindex: -1,
      "data-tile-size": tileSize,
      "data-tile-span": spanText(this.#span),
      ...tileShapeAttrsOf(this.#span),
      class: cn(tile, tileFrame, tileShapeFrame[this.#span.shape ?? "rect"]),
    });
    const title = new EditableTitle({
      id: titleId,
      label: strings.titleLabel,
      hint: strings.clickToRename,
      onChange: (next) => this.#call("workspace.card.rename", { cardId: id, title: next }),
    });
    const icon = h("span", { class: "flex shrink-0" });
    const number = h("span", {
      id: dialogId("tile-number"),
      "data-card-number": "",
      class: tileNumber,
    });
    const count = h("span", { "data-tile-count": "", class: tileCount });
    const add = this.#addButton(id, "xs");
    const typed = h("div", { class: "flex items-center" });
    const entriesGroup = [placed(typed), placed(toolbarDivider(true))];
    const leadBadge = h("span", { class: "contents" });
    const menu = this.#menuButton(id, "xs");
    const last = iconButton(
      {
        icon: "maximize-2",
        label: strings.open,
        size: "xs",
        onClick: () => this.#open(id),
      },
      this.#iconResolver,
    );
    const addGroup = [placed(add.element), placed(toolbarDivider(true))];
    const middleGroup = menu ? [placed(menu.element)] : [];
    const lastGroup = [placed(toolbarDivider(true)), placed(last.element)];
    const box = h("div", { class: VIEW_BOX });
    frame.append(
      h(
        "header",
        { class: tileHeader },
        h("div", { class: "flex shrink-0 items-center gap-2" }, icon, number, leadBadge),
        h("div", { "data-no-drag": "", "data-tile-title": "", class: tileTitle }, title.element),
        count,
        this.#toolbar(true, ...addGroup, ...entriesGroup, ...middleGroup, ...lastGroup),
      ),
      h("div", { class: tileBody[tileSize] }, box),
    );
    const resize = this.#tileResize(id, frame);
    frame.append(resize.handle);
    const actions = this.#actions;
    if (actions) {
      this.#stops.push(
        contextMenuTriggers(frame, (opener, at) =>
          actions.openMenu({ cardId: id, opener, trigger: "context", ...(at ? { at } : {}) }),
        ),
      );
    }
    const chrome: Chrome = {
      icon,
      badge: number,
      summaryBadge: leadBadge,
      entries: typed,
      entriesGroup,
      title,
      add,
      addGroup,
      ...(menu ? { menu } : {}),
      middleGroup,
      last,
      lastGroup,
      tile: { count, titleId },
    };
    return {
      frame,
      chrome,
      box,
      recommended: undefined,
      drop: this.#tileDrop(id, frame, icon),
      resize,
    };
  }

  /**
   * A tile's resize handle (spec 05-shell §1.6, DS §2.4.2): the corner grip shell-common
   * `attachTileResize` drives with the tile resize controller's session (each resize one
   * `workspace.card.setTile`); `sync` shows it where the controller gives it attributes (hidden
   * otherwise) and writes them. The controller is made from the card's own store, registry and
   * options, so a card on its own has the handle too.
   */
  #tileResize(id: string, frame: HTMLElement) {
    const handle = h("span", {
      [TILE_RESIZE_ATTR]: "",
      "data-no-drag": "",
      hidden: true,
      class: tileResizeHandle,
    });
    const store = this.#store;
    const registry = this.#commands;
    const controller =
      store && registry
        ? createTileResizeController({ store, registry, config: this.#config })
        : undefined;
    if (controller) {
      this.#stops.push(
        attachTileResize(
          handle,
          controller.session({
            id,
            frame: () => frame,
            span: () => this.#span,
            grid: () => this.#tileGrid,
          }),
        ),
      );
    }
    const sync = () => {
      const attrs = controller?.handle(id, this.#span, this.#tileGrid) ?? null;
      handle.hidden = attrs === null;
      if (!attrs || handle.hasAttribute("data-resizing")) return;
      for (const name of HANDLE_ATTRS) if (!(name in attrs)) handle.removeAttribute(name);
      setAttrs(handle, attrs);
    };
    this.#syncResize = sync;
    this.#stops.push(() => {
      if (this.#syncResize === sync) this.#syncResize = null;
    });
    return { handle, sync };
  }

  /**
   * A tile frame's drag wiring (spec 03-views §4), when the card has the workspace's drag state.
   */
  #tileDrop(id: string, frame: HTMLElement, icon: Element, docked = false) {
    const drag = this.#drag;
    if (!drag) return undefined;
    const tintLabel = this.#config.strings.dropToTrash;
    const where = {
      ring: frame,
      trash: frame,
      trashClasses: trashRing,
      tint: frame,
      tintLabel,
      icon,
    };
    return () => tileDrag(drag, frame, id, { where, docked: () => docked });
  }

  /**
   * A tile re-renders when its card is docked or undocked (spec 05-shell §1.4): the placeholder
   * replaces the live tile and back. `shown` is what it shows now.
   */
  #watchDocked(shown: boolean): void {
    const store = this.#store;
    const id = this.getAttribute("card-id");
    if (!store || !id) return;
    this.#stops.push(
      store.subscribe((state) => {
        if ((selectDockSlot(state, id) !== undefined) !== shown) this.#queueRefresh();
      }),
    );
  }

  /**
   * The docked card's tile (spec 05-shell §1.4): a placeholder, never a second live view. Its frame
   * keeps the tile's size and number; the body (dimmed, a "Docked" badge) is a button that switches
   * to the dock (`workspace.nav.focus` on the docked card); the card menu (`⋮` and the context-menu
   * entry points) offers Undock. A drop target like a tile, never a drag source (plan decision 94).
   */
  #placeholder(id: string): void {
    const store = this.#store;
    if (!store) return;
    const config = this.#config;
    const { strings } = config;
    const node = selectNode(store.getState().tree, id);
    if (!node) return;
    const titleId = dialogId("tile-title");
    const dockedId = dialogId("tile-docked");
    const frame = h("article", {
      "data-chlorofil-card": id,
      "data-docked-tile": "",
      "aria-labelledby": `${titleId} ${dockedId}`,
      tabindex: -1,
      "data-tile-size": this.#tileSize(),
      "data-tile-span": spanText(this.#span),
      class: cn(tile, tileFrame, "bg-muted/40"),
    });
    const icon = h("span", { class: "flex shrink-0" });
    const number = h("span", { "data-card-number": "", class: tileNumber });
    const title = h("span", {
      id: titleId,
      "data-tile-title": "",
      class: dockedTileTitle,
    });
    const slotIcon = h("span", { class: "contents" });
    const show = h(
      "button",
      {
        type: "button",
        "aria-label": strings.showInDock,
        class: cn(
          "flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground opacity-70 hover:opacity-100",
          focusRing,
          "focus-visible:ring-inset",
        ),
      },
      slotIcon,
      h(
        "span",
        {
          id: dockedId,
          class: "rounded-full border border-border px-2 py-0.5 text-xs font-medium",
        },
        strings.docked,
      ),
    );
    show.addEventListener("click", () => this.#call("workspace.nav.focus", { cardId: id }));
    const menu = this.#menuButton(id, "xs", false);
    frame.append(
      h(
        "header",
        { class: tileHeader },
        h("div", { class: "flex shrink-0 items-center gap-2" }, icon, number),
        title,
        menu ? this.#toolbar(true, menu.element) : null,
      ),
      show,
    );
    this.#frame = frame;
    this.#stops.push(
      adoptShellStyles(this.#root, frame, this.#config.cardStyleSheets),
      installTooltips({ host: frame, styled: shellStyled }),
    );
    this.#root.append(frame);
    const actions = this.#actions;
    if (actions) {
      this.#stops.push(
        contextMenuTriggers(frame, (opener, at) =>
          actions.openMenu({ cardId: id, opener, trigger: "context", ...(at ? { at } : {}) }),
        ),
      );
    }
    const dragging = this.#tileDrop(id, frame, icon, true)?.();
    if (dragging) this.#stops.push(dragging.dispose);
    const draw = () => {
      const current = selectNode(store.getState().tree, id);
      if (!current) return;
      const shown = shownNumber(
        config,
        current,
        selectDisplayNumber(store.getState().tree, current.id),
      );
      const ref = typeIconRef(current);
      const iconKey = JSON.stringify(ref);
      if (icon.dataset["icon"] !== iconKey) {
        icon.dataset["icon"] = iconKey;
        icon.replaceChildren(iconElement(ref, this.#iconResolver, 20, "text-muted-foreground"));
      }
      const slot = selectDockSlot(store.getState(), id) ?? "side";
      if (slotIcon.dataset["slot"] !== slot) {
        slotIcon.dataset["slot"] = slot;
        slotIcon.replaceChildren(
          iconElement(
            { name: slot === "bottom" ? "panel-bottom" : "panel-right" },
            this.#iconResolver,
            24,
          ),
        );
      }
      const registry = this.#commands;
      if (registry)
        menu?.setReason(toolReason(registry, strings, "ui.cardMenu.open", { cardId: id }));
      const uid = showsCardId(config, current) ? current.id : null;
      number.textContent = shown;
      setAttrs(number, { hidden: !shown, title: uid });
      title.textContent = current.title;
      setAttrs(frame, { "data-selected": inSelection(store.getState(), id) ? "true" : null });
    };
    draw();
    this.#stops.push(store.subscribe(draw), onCardTypesChanged(draw));
  }

  #toolbar(compact: boolean, ...items: (Element | Placed)[]): HTMLElement {
    return h(
      "div",
      {
        role: "group",
        "aria-label": this.#config.strings.cardToolbar,
        class: cardToolbar(compact),
      },
      ...items.map((item) => (item instanceof Element ? item : item.node())),
    );
  }

  /**
   * Plus (spec 05-shell §4.2), by the React shell's rules (shell-common `addEntries`, templates
   * included): with at most one entry `checkCall` accepts under the card now, it adds that (the
   * link type opens the link picker instead); with more it is a menu of them, by label.
   */
  #addButton(id: string, size: "xs" | "sm"): IconButtonHandle {
    const open = (focusLast: boolean) => {
      const node = this.#store && selectNode(this.#store.getState().tree, id);
      const registry = this.#commands;
      if (!node || !registry) return;
      const { strings } = this.#config;
      const tree = this.#store?.getState().tree;
      const types = addChoices(registry, node).types;
      const entries = addEntries(registry, strings, node, types, tree);
      const run = (entry: AddEntry) =>
        this.#actions
          ? this.#actions.add(id, entry)
          : entry.upload
            ? addFromFile(registry, strings, id, entry.type)
            : entry.templateId !== undefined
              ? this.#call("workspace.template.use", {
                  templateId: entry.templateId,
                  parentId: id,
                })
              : entry.picker
                ? this.#call("ui.linkPicker.open", { parentId: id })
                : this.#call("workspace.card.create", { parentId: id, type: entry.type });
      if (entries.length > 1) {
        const label = button.element.getAttribute("aria-label") ?? strings.addCard;
        const items = entries.map((entry) => ({ ...entry, onSelect: () => run(entry) }));
        openListMenu(button.element, label, items, this.#iconResolver, { focusLast });
      } else if (entries[0]) run(entries[0]);
    };
    const button: IconButtonHandle = iconButton(
      {
        icon: "plus",
        label: this.#config.strings.addCard,
        size,
        attrs: { "aria-haspopup": "menu", "aria-expanded": "false" },
        onClick: () => open(false),
      },
      this.#iconResolver,
    );
    openOnArrows(button.element, open);
    return button;
  }

  /**
   * The `⋮` "Card actions" menu button (spec 05-shell §4.1, §3) when the card has `actions`: Enter,
   * Space or Down open the menu on its first item, Up on its last. `anchor`: a menu no entry point
   * asked for opens under it (not under the docked card's placeholder: the dock has the button).
   */
  #menuButton(id: string, size: "xs" | "sm", anchor = true): IconButtonHandle | undefined {
    const actions = this.#actions;
    if (!actions) return undefined;
    const open = (focusLast: boolean) =>
      actions.openMenu({
        cardId: id,
        opener: button.element,
        trigger: "button",
        ...(focusLast ? { focusLast } : {}),
      });
    const button: IconButtonHandle = iconButton(
      {
        icon: "ellipsis-vertical",
        label: this.#config.strings.cardActions,
        size,
        attrs: { "aria-haspopup": "menu", "aria-expanded": "false", "data-card-menu-button": id },
        onClick: () => open(false),
      },
      this.#iconResolver,
    );
    openOnArrows(button.element, open);
    if (anchor) this.#stops.push(actions.bindMenuButton(id, button.element));
    return button;
  }

  /** Share (spec 06-persistence-sync §9.3): "Link copied" on the button for 2s after a copy. */
  #share(id: string, button: IconButtonHandle): void {
    const { strings } = this.#config;
    const done = this.#actions
      ? this.#actions.share(id)
      : (this.#commands
          ?.callTool("workspace.share.copyLink", { cardId: id }, "ui")
          .then((result) => !result.isError) ?? Promise.resolve(false));
    void done.then((ok) => {
      if (!ok) return;
      button.setLabel(strings.linkCopied, "check");
      setTimeout(() => button.setLabel(strings.share, "share-2"), 2000);
    });
  }

  #updateChrome(chrome: Chrome, node: CardNode, canRename: boolean): void {
    const store = this.#store;
    const registry = this.#commands;
    if (!store || !registry) return;
    const config = this.#config;
    const { strings } = config;
    const number = shownNumber(config, node, selectDisplayNumber(store.getState().tree, node.id));
    const uid = showsCardId(config, node) ? node.id : null;
    const ref = typeIconRef(node);
    const iconKey = JSON.stringify(ref);
    if (chrome.icon.dataset["icon"] !== iconKey) {
      chrome.icon.dataset["icon"] = iconKey;
      chrome.icon.replaceChildren(
        iconElement(ref, this.#iconResolver, 20, "text-muted-foreground"),
      );
    }
    chrome.badge.textContent = number;
    setAttrs(chrome.badge, { hidden: !number, title: uid });
    const tree = store.getState().tree;
    const summary = selectSummary(tree, node.id);
    const shownBadge = badgeOf(summary);
    const badgeKey = JSON.stringify(shownBadge ?? null);
    if (chrome.summaryBadge.dataset["badge"] !== badgeKey) {
      chrome.summaryBadge.dataset["badge"] = badgeKey;
      chrome.summaryBadge.replaceChildren(
        ...(shownBadge
          ? [
              h(
                "span",
                {
                  "data-summary-badge": "",
                  title: shownBadge.text,
                  class: cn(summaryBadge, summaryBadgeTone[shownBadge.tone]),
                },
                shownBadge.text,
              ),
            ]
          : []),
      );
    }
    const typed = toolbarEntries(
      registry,
      strings,
      tree,
      node,
      summary,
      chrome.tile ? "thumbnail" : "full",
    ).shown;
    const typedKey = JSON.stringify(typed.map((e) => [e.key, e.label, e.icon, e.disabledReason]));
    if (chrome.entries.dataset["entries"] !== typedKey) {
      chrome.entries.dataset["entries"] = typedKey;
      keepFocus(chrome.entries, () =>
        chrome.entries.replaceChildren(
          ...typed.map((entry) => {
            const button = iconButton(
              {
                icon: entry.icon,
                label: entry.label,
                size: chrome.tile ? "xs" : "sm",
                attrs: { "data-type-entry": entry.tool, [FOCUS_KEY_ATTR]: entry.key },
                onClick: () => void registry.callTool(entry.tool, entry.args, "ui"),
              },
              this.#iconResolver,
            );
            button.setReason(entry.disabledReason);
            return button.element;
          }),
        ),
      );
    }
    for (const part of chrome.entriesGroup) part.show(typed.length > 0);
    if (chrome.tile) {
      const { count, titleId } = chrome.tile;
      this.#frame?.setAttribute(
        "aria-labelledby",
        number ? `${chrome.badge.id} ${titleId}` : titleId,
      );
      const children = liveChildren(node).length;
      const text = counted(children, strings.childCountOne, strings.childCount);
      if (count.dataset["n"] !== String(children)) {
        count.dataset["n"] = String(children);
        count.replaceChildren(
          h("span", { "aria-hidden": "true" }, String(children)),
          h("span", { class: "sr-only" }, text),
        );
      }
      setAttrs(count, { hidden: children === 0, title: text });
    }
    if (chrome.uuid) {
      chrome.uuid.textContent = uid ?? "";
      setAttrs(chrome.uuid, { title: uid });
      const line = chrome.uuid.parentElement;
      if (line) line.hidden = !showsCardIdLine(config, node);
    }
    chrome.title.set(node.title, canRename);
    const shareTool = this.#actions?.shareTool() ?? "workspace.share.copyLink";
    const { add, share, last } = toolbarModel(
      registry,
      strings,
      node,
      chrome.tile ? "thumbnail" : "full",
      shareTool,
    );
    chrome.add.setLabel(add.label);
    chrome.add.setReason(add.reason);
    const many = add.shown && add.types.length + templateChoices(registry, node, tree).length > 1;
    if (many !== chrome.add.element.hasAttribute("aria-haspopup")) {
      setAttrs(chrome.add.element, {
        "aria-haspopup": many ? "menu" : null,
        "aria-expanded": many ? "false" : null,
      });
    }
    for (const part of chrome.addGroup) part.show(add.shown);
    if (chrome.share) {
      chrome.share.setReason(share.reason);
      chrome.share.place.show(share.shown);
    }
    chrome.menu?.setReason(toolReason(registry, strings, "ui.cardMenu.open", { cardId: node.id }));
    const middle = (chrome.share !== undefined && share.shown) || chrome.menu !== undefined;
    for (const part of chrome.middleGroup) part.show(middle);
    if (!chrome.docked) chrome.last.setReason(last.reason);
    const lastShown = chrome.docked === true || last.shown;
    const [lastDivider, lastButton] = chrome.lastGroup;
    lastDivider?.show(lastShown && middle);
    lastButton?.show(lastShown);
  }

  /**
   * Where the context functions of a view of card `id` go (spec 03-views §1), or undefined before
   * the card has its store and commands: this card's bridges, layouts, prompts and error report.
   * The Settings dialog's views take the stage card's.
   */
  viewHost(
    id: string,
    tileBox: ValueCell<TileBox | undefined> = valueCell<TileBox | undefined>(undefined),
  ): ContextHost | undefined {
    const store = this.#store;
    const registry = this.#commands;
    if (!store || !registry) return undefined;
    const { app, assistant, activity, blobs, hold } = this.#bridges;
    const confirms = createPromptSlot(false);
    const picks = createPromptSlot<PickValue | null>(null);
    return {
      store,
      registry,
      dev: import.meta.env.DEV,
      ...(app ? { app } : {}),
      ...(assistant ? { assistant } : {}),
      ...(activity ? { activity } : {}),
      ...(blobs ? { blobs } : {}),
      onViewError: (error: unknown, info: ErrorInfo) =>
        this.dispatchEvent(
          new CustomEvent(VIEW_ERROR_EVENT, {
            bubbles: true,
            composed: true,
            detail: { error, ...info },
          }),
        ),
      mountLayout: (el: HTMLElement, spec: LayoutSpec) => this.#mountLayout(id, el, spec),
      mountChildIcons: (el: HTMLElement) => this.#mountIcons(id, el, tileBox),
      mountIcon: (el: HTMLElement, icon: IconRef, px: number) => {
        const drawn = iconElement(icon, this.#iconResolver, px);
        el.append(drawn);
        return { unmount: () => drawn.remove() };
      },
      renderTile: (el: HTMLElement, target: string) =>
        inlineTileInto(el, target, {
          store,
          registry,
          config: this.#config,
          iconResolver: this.#iconResolver,
        }),
      mountFields: (el: HTMLElement) => fieldsFormInto(el, id, store, registry, this.#config),
      confirm: (request, signal) =>
        confirms.open(signal, (answer) => this.#confirmPrompt(request, answer)),
      pick: (anchor, options, signal) =>
        picks.open(signal, (answer) => this.#pickPrompt(anchor, options, answer)),
      ...(hold ? { hold } : {}),
    };
  }

  /**
   * Mounts the view `source` of the card into `box`: the type's view (a lazy one shows the
   * skeleton until it loads), the Invalid data full view (elements/fallbacks.ts), else the Unknown
   * type or Invalid data notice; a view that throws shows the render failure with Reload card
   * (spec 03-views §1 rule 5). `tile`: a tile's span, for `ctx.tile` (decision 215); the child
   * icons fit the latest `ctx.tile`. Returns the unmount.
   */
  #mountView(
    id: string,
    node: CardNode,
    size: HostSize,
    source: ViewSource<HostSize>,
    box: HTMLElement,
    onContext?: (ctx: FullContext) => void,
    tile?: ValueCell<ResolvedTile>,
  ): () => void {
    const tileBox = valueCell<TileBox | undefined>(undefined);
    const host = this.viewHost(id, tileBox);
    if (!host) return () => undefined;
    const { strings } = this.#config;
    const lazy: SizedView<HostSize> | null =
      source.kind === "view"
        ? source.lazy
        : source.kind === "invalid" && size === "full"
          ? invalidDataView(source.def, strings, this.#iconResolver)
          : null;
    if (!lazy) {
      box.replaceChildren(this.#fallback(node, size, source));
      return () => box.replaceChildren();
    }
    let live = true;
    let stop = (): void => undefined;
    const fail = (error: unknown) => {
      stop();
      if (!live) return;
      const reload = textButton(strings.reload);
      reload.addEventListener("click", () => {
        box.replaceChildren();
        start();
      });
      box.replaceChildren(
        h(
          "div",
          {
            role: "alert",
            class:
              "flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-sm",
          },
          h("p", { class: "font-medium text-destructive" }, strings.renderFailed),
          h("p", { class: "max-w-prose break-words text-muted-foreground" }, messageOf(error)),
          reload,
        ),
      );
    };
    const run = (view: CardView<ContextBySize[HostSize]>) => {
      stop = mountCardView({
        host,
        id,
        size,
        view,
        box,
        className: VIEW_BOX,
        onError: fail,
        ...(tile ? { tile } : {}),
        onContext: (ctx: ContextBySize[HostSize]) => {
          if (ctx.size === "full") onContext?.(ctx);
          else tileBox.set(ctx.tile);
        },
      });
    };
    const start = () => {
      const ready = loadedView(lazy);
      if (ready) {
        run(ready);
        return;
      }
      const skeleton = h("div", {
        "aria-hidden": "true",
        class: "min-h-16 flex-1 animate-pulse rounded-md bg-muted",
      });
      box.replaceChildren(skeleton);
      loadView(lazy).then(
        (view) => {
          if (!live) return;
          skeleton.remove();
          run(view);
        },
        (error: unknown) => {
          if (live) reportViewError(host, error, id, size);
          fail(error);
        },
      );
    };
    start();
    return () => {
      live = false;
      stop();
    };
  }

  /**
   * The Unknown type notices and the Invalid data thumbnail (spec 02-card-types §2.1), in the
   * shell's wording.
   */
  #fallback(node: CardNode, size: HostSize, source: ViewSource<HostSize>): HTMLElement {
    const { strings } = this.#config;
    const unknown = source.kind === "unknown";
    const type = source.kind === "invalid" ? typeLabel(strings, source.def) : node.type;
    const title = unknown ? fill(strings.unknownTypeTitle, { type }) : strings.invalidDataTitle;
    const body = unknown
      ? fill(strings.unknownTypeBody, { type })
      : fill(strings.invalidDataBody, { type });
    return h(
      "div",
      { class: "flex flex-1 flex-col items-center justify-center gap-2 p-2 text-center" },
      iconElement(
        UNKNOWN_TYPE_ICON,
        this.#iconResolver,
        24,
        unknown ? "text-muted-foreground" : "text-destructive",
      ),
      h("p", { class: "text-sm font-medium" }, title),
      size === "full" ? h("p", { class: "max-w-prose text-sm text-muted-foreground" }, body) : null,
    );
  }

  /**
   * `ctx.confirm`'s dialog (spec 03-views §1.7): the shell's confirmation in this card's frame, so
   * its styles and theme apply; Cancel focused, Escape and the backdrop cancel. Returns its close.
   */
  #confirmPrompt(request: ConfirmOptions, answer: (yes: boolean) => void): () => void {
    const frame = this.#frame;
    if (!frame) {
      answer(false);
      return () => undefined;
    }
    const shown = confirmShown(this.#config.strings, request);
    const modal = confirmDialog(frame, shown, {
      cancelLabel: shown.cancelLabel,
      destructive: shown.destructive,
      name: "view-confirm",
      onConfirm: () => answer(true),
      onCancel: () => answer(false),
    });
    return modal.close;
  }

  /**
   * `ctx.pick`'s picker (spec 03-views §1.7): the shell's menu under `anchor`, one
   * `menuitemradio` per item, the selected one checked and focused; Escape, a press outside and
   * Tab answer null. Returns its close.
   */
  #pickPrompt(
    anchor: HTMLElement,
    options: PickOptions,
    answer: (value: PickValue | null) => void,
  ): () => void {
    const host = this.#frame;
    if (!host) {
      answer(null);
      return () => undefined;
    }
    const menu = openPopupMenu({
      label: pickLabelOf(this.#config.strings, options),
      entries: options.items.map((item, i) => ({
        kind: "item",
        key: pickKey(i),
        label: item.label,
        role: "menuitemradio",
        checked: item.value === options.selected,
        ...(item.description ? { description: item.description } : {}),
        ...(item.disabled ? { disabled: true } : {}),
        onSelect: () => answer(item.value),
      })),
      anchor,
      opener: anchor,
      host,
      resolver: this.#iconResolver,
      align: "start",
      initialKey: selectedPickKey(options),
      onClose: () => queueMicrotask(() => answer(null)),
    });
    return menu.close;
  }

  /**
   * `ctx.mountLayout` (spec 03-views §3, decision 154; `ctx.mountChildGrid` too): the layout of the
   * card's children or a query's matches (elements/layout.ts); a grid of the children is this
   * card's own grid of tiles, with leaf cards as rows under it.
   */
  #mountLayout(id: string, el: HTMLElement, spec: LayoutSpec): Disposable {
    const store = this.#store;
    const registry = this.#commands;
    if (!store || !registry) return { unmount: () => undefined };
    return mountLayout(el, id, spec, {
      store,
      registry,
      config: this.#config,
      iconResolver: this.#iconResolver,
      actions: this.#actions,
      drag: this.#drag,
      tile: (child) => this.#tile(child, DEFAULT_TILE_SPAN, undefined),
      grid: (box) => this.#mountGrid(id, box, spec),
      thumbnail: (box, child) => {
        const node = selectNode(store.getState().tree, child);
        if (!node) return () => undefined;
        const source = viewSourceOf(node, "thumbnail", this.#config.strings);
        return this.#mountView(child, node, "thumbnail", source, box);
      },
      view: (box, child, childSize) => {
        const node = selectNode(store.getState().tree, child);
        if (!node) return () => undefined;
        const source = viewSourceOf(node, childSize, this.#config.strings);
        return this.#mountView(child, node, childSize, source, box);
      },
      icon: (child) => this.#layoutIcon(child),
    });
  }

  /**
   * Card `id`'s icon cell as an `icons` layout item (decision 209): the icon tile of a thumbnail
   * (`#iconTile`), drawn by this card; its drag wiring and icon view are the cell's to refresh and
   * unmount.
   */
  #layoutIcon(id: string): LayoutIconCell {
    const tree = this.#store?.getState().tree;
    const node = tree && selectNode(tree, id);
    if (!tree || !node) {
      return { element: h("div"), refresh: () => undefined, dispose: () => undefined };
    }
    const drags: { readonly refresh: () => void; readonly dispose: () => void }[] = [];
    const element = this.#iconTile(node, selectDisplayNumber(tree, id), (drag) => drags.push(drag));
    return {
      element,
      refresh: () => {
        for (const drag of drags) drag.refresh();
      },
      dispose: () => {
        for (const drag of drags) drag.dispose();
        element.remove();
      },
    };
  }

  /**
   * The card's grid of child tiles: one tile per child but the leaf cards (decision 156), kept in
   * child order (spec 02-card-types §1); in the dock the dock's grid (spec 05-shell §1.4). Each
   * tile at the span `tileSpansIn` resolves for it in `spec`'s grid (decisions 211, 217), fitted to
   * the columns the grid has (measured, so `clamp: "shrink"` and `fit: "row"` follow a resize); the
   * container's geometry and packing options over the mount's.
   */
  #mountGrid(id: string, el: HTMLElement, spec: LayoutSpec): Disposable {
    const store = this.#store;
    if (!store) return { unmount: () => undefined };
    const docked = this.hasAttribute("dock");
    const packing = gridPacking(this.#config.tiles, spec.options);
    const grid = h("div", {
      "data-tile-grid": "",
      "data-packing": packing,
      "data-fit": gridFit(this.#config.tiles, spec.options),
      class: cn(docked ? dockGrid : tileGrid, tileGridPacking[packing]),
    });
    for (const [name, value] of Object.entries(gridStyleOf(spec.options))) {
      grid.style.setProperty(name, value);
    }
    el.append(grid);
    const tiles = new Map<string, ChlorofilCard>();
    this.#grids.add(tiles);
    let gridSpec = tileGridFor(spec.layout, spec.options, docked);
    let columns: number | undefined;
    let spans = new Map<string, ResolvedTile>();
    const fitSpans = () => {
      const nodes = selectChildren(store.getState().tree, id)
        .filter((child) => !isLeafType(child.type))
        .slice(0, limit);
      const fitted = tileSpansIn(nodes, this.#config.tiles, gridSpec, columns);
      spans = new Map(nodes.map((child, n) => [child.id, fitted[n] ?? DEFAULT_TILE_SPAN]));
    };
    const spanOf = (key: string): ResolvedTile => spans.get(key) ?? DEFAULT_TILE_SPAN;
    const resize = () => {
      fitSpans();
      for (const [key, tile] of tiles) {
        tile.tileGrid = gridSpec;
        tile.span = spanOf(key);
      }
    };
    const left = docked ? null : this.#gridLeft;
    this.#gridLeft = null;
    const node = selectNode(store.getState().tree, id);
    let limit =
      left !== null && node
        ? firstRenderTiles(
            store.getState().tree,
            node,
            left,
            firstPaintTiles(window.innerWidth, window.innerHeight),
          )
        : Infinity;
    let shown: readonly CardNode[] | undefined;
    const sync = () => {
      const children = selectChildren(store.getState().tree, id);
      if (children === shown) return;
      shown = children;
      fitSpans();
      reconcile(
        grid,
        children
          .filter((child) => !isLeafType(child.type))
          .slice(0, limit)
          .map((child) => child.id),
        tiles,
        (key) => this.#tile(key, spanOf(key), gridSpec),
      );
      resize();
    };
    sync();
    const off = store.subscribe(sync);
    const stopColumns = observeGridMeasure(grid, this.#config.tiles, (now) => {
      columns = now.columns;
      gridSpec = tileGridFor(spec.layout, spec.options, docked, now.breakpoint);
      resize();
    });
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (limit !== Infinity) {
      frame = requestAnimationFrame(() => {
        timer = setTimeout(() => {
          limit = Infinity;
          shown = undefined;
          sync();
        });
      });
    }
    return {
      unmount: () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        off();
        stopColumns();
        grid.remove();
        this.#grids.delete(tiles);
      },
    };
  }

  #tile(id: string, span: ResolvedTile, grid: TileGrid | undefined): ChlorofilCard {
    const tile = document.createElement(CARD_TAG);
    if (!(tile instanceof ChlorofilCard)) throw new Error(`<${CARD_TAG}> is not defined`);
    setAttrs(tile, { "card-id": id, size: "thumbnail", class: cn("block", tileGridItem) });
    tile.#store = this.#store;
    tile.#commands = this.#commands;
    tile.#iconResolver = this.#iconResolver;
    tile.#config = this.#config;
    tile.#titles = this.#titles;
    tile.#inbound = false;
    tile.#actions = this.#actions;
    tile.#drag = this.#drag;
    tile.#bridges = this.#bridges;
    tile.#span = span;
    tile.#tileGrid = grid;
    tile.#applySpan();
    return tile;
  }

  /**
   * `ctx.mountChildIcons`: the grandchildren as Open buttons (spec 02-card-types §1, 05-shell
   * §6.1), as icons or, as the card's type's `childPreview` says (decision 189), `list` rows or a
   * `table`. Redrawn when the children, the docked card, the preview or a shown child's summary
   * changes (its badge, as React's icon tile subscribes to it) or the fit of the view's `ctx.tile`
   * (`tile`, `iconGridFit`) changes; a focused Open button is focused again after a redraw.
   */
  #mountIcons(id: string, el: HTMLElement, tile: ValueCell<TileBox | undefined>): Disposable {
    const store = this.#store;
    if (!store) return { unmount: () => undefined };
    const wrap = h("div", { class: "flex h-full flex-col" });
    el.append(wrap);
    let shown: readonly CardNode[] | undefined;
    let shownDocked: string | undefined;
    let shownPreview: ChildPreview | undefined;
    let shownSummaries: readonly Summary[] = [];
    let shownSlots = 0;
    let shownColumns: number | undefined;
    let drags: { readonly refresh: () => void; readonly dispose: () => void }[] = [];
    const sync = () => {
      const state = store.getState();
      const { tree } = state;
      for (const drag of drags) drag.refresh();
      const parent = selectNode(tree, id);
      const all = parent ? selectRowChildren(parent) : [];
      const preview = parent ? childPreviewOf(parent) : "icons";
      const fit = iconGridFit(preview, tile.get(), this.#tileSize());
      const { shown: visible, more } = foldIconGrid(all, fit.slots);
      const summaries = visible.map((child) => selectSummary(tree, child.id));
      const docked = dockedKey(state);
      if (
        all === shown &&
        docked === shownDocked &&
        preview === shownPreview &&
        fit.slots === shownSlots &&
        fit.columns === shownColumns &&
        summaries.length === shownSummaries.length &&
        summaries.every((summary, i) => summary === shownSummaries[i])
      ) {
        return;
      }
      shown = all;
      shownDocked = docked;
      shownPreview = preview;
      shownSummaries = summaries;
      shownSlots = fit.slots;
      shownColumns = fit.columns;
      const active = this.#root.activeElement;
      const focusedId =
        active && wrap.contains(active)
          ? active.closest(`[${CARD_ATTR}]`)?.getAttribute(CARD_ATTR)
          : undefined;
      for (const drag of drags) drag.dispose();
      drags = [];
      const wired = (drag: { readonly refresh: () => void; readonly dispose: () => void }) =>
        drags.push(drag);
      const { strings } = this.#config;
      const refocus = () => {
        if (!focusedId) return;
        wrap.querySelector<HTMLElement>(`button[${CARD_ATTR}="${CSS.escape(focusedId)}"]`)?.focus();
      };
      const moreText = more > 0 ? fill(strings.moreCards, { n: more }) : null;
      if (preview !== "icons") {
        const rows = visible.map((child) =>
          this.#previewRow(preview, child, selectDisplayNumber(tree, child.id), wired),
        );
        wrap.replaceChildren(previewBody(preview, rows, moreText, strings));
        refocus();
        return;
      }
      wrap.replaceChildren(
        h(
          "div",
          {
            class: cardIconGrid,
            style: Object.entries(iconGridStyleOf(fit.columns))
              .map(([name, value]) => `${name}:${value}`)
              .join(";"),
          },
          ...visible.map((child) =>
            this.#iconTile(child, selectDisplayNumber(tree, child.id), wired),
          ),
          ...(moreText ? [h("p", { class: cardIconMore }, moreText)] : []),
        ),
      );
      refocus();
    };
    sync();
    const off = store.subscribe(sync);
    const offTile = tile.subscribe(sync);
    return {
      unmount: () => {
        off();
        offTile();
        for (const drag of drags) drag.dispose();
        wrap.remove();
      },
    };
  }

  /** Why Open on `node` is refused (spec 05-shell §6.1), or null. */
  #openWhy(node: CardNode): string | null {
    const registry = this.#commands;
    const { strings } = this.#config;
    return registry
      ? openRefusal(node, (tool, args) => toolReason(registry, strings, tool, args))
      : null;
  }

  /** `node`'s summary badge (spec 02-card-types §2.7), if any. */
  #badgeOf(node: CardNode) {
    return this.#store ? badgeOf(selectSummary(this.#store.getState().tree, node.id)) : undefined;
  }

  /**
   * Wires a child's Open control in a thumbnail, an icon tile or a preview row: "Open <number>
   * <title> <badge>" with the refusal `why` as tooltip and description; the click opens the card
   * unless refused; with `actions` its context-menu entry points open that card's menu (spec
   * 05-shell §3). Its `frame` is a drag source and drop target like a thumbnail (spec 03-views §4),
   * `trashClasses` its trash highlight (without `relative` on a positioned row), `axis` its edge
   * zones' axis (`y` for a preview row; default `x`); the docked card's is a drop target only (plan
   * decision 94). `wired` gets its drag wiring.
   */
  #wireOpener(
    node: CardNode,
    shown: string,
    why: string | null,
    target: {
      readonly button: HTMLElement;
      readonly frame: HTMLElement;
      readonly tint: HTMLElement;
      readonly trashClasses: string;
      readonly icon?: Element | undefined;
      readonly axis?: DropAxis;
    },
    wired: (drag: { readonly refresh: () => void; readonly dispose: () => void }) => void,
  ): void {
    const { strings } = this.#config;
    const { button, frame, tint, trashClasses, icon, axis } = target;
    setAttrs(button, {
      "aria-label": [strings.open, shown, node.title, this.#badgeOf(node)?.text]
        .filter(Boolean)
        .join(" "),
      "aria-disabled": why !== null ? "true" : null,
      "aria-description": why,
    });
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (why === null) this.#open(node.id, this.hasAttribute("stage") ? frame : this);
    });
    const actions = this.#actions;
    if (actions) {
      contextMenuTriggers(button, (opener, at) =>
        actions.openMenu({ cardId: node.id, opener, trigger: "context", ...(at ? { at } : {}) }),
      );
    }
    const drag = this.#drag;
    if (drag) {
      const docked = () =>
        this.#store ? selectDockSlot(this.#store.getState(), node.id) !== undefined : false;
      const where = {
        ring: frame,
        ringClasses: childNestRing,
        trash: frame,
        trashClasses,
        tint,
        tintLabel: strings.dropToTrash,
        icon,
      };
      wired(tileDrag(drag, frame, node.id, { where, docked, ...(axis ? { axis } : {}) }));
    }
  }

  /**
   * A `list` or `table` preview row of `node` (decision 189), opening it as its icon tile would.
   */
  #previewRow(
    kind: Exclude<ChildPreview, "icons">,
    node: CardNode,
    number: string,
    wired: (drag: { readonly refresh: () => void; readonly dispose: () => void }) => void,
  ): HTMLElement {
    const shown = shownNumber(this.#config, node, number);
    const why = this.#openWhy(node);
    const badge = this.#badgeOf(node);
    const row = previewRow(kind, node, this.#config.strings, {
      icon: iconElement(typeIconRef(node), this.#iconResolver, 16),
      ...(this.#config.chrome.openGlyph
        ? { open: iconElement({ name: "maximize-2" }, this.#iconResolver, 12) }
        : {}),
      ...(badge
        ? {
            badge: h(
              "span",
              {
                "data-summary-badge": "",
                title: badge.text,
                class: cn(summaryBadge, summaryBadgeTone[badge.tone]),
              },
              badge.text,
            ),
          }
        : {}),
    });
    setAttrs(row.button, { title: why ?? iconTooltip(shown, node.title) });
    row.frame.classList.add(dragSourceFaded);
    this.#wireOpener(node, shown, why, { ...row, trashClasses: childDangerRing, axis: "y" }, wired);
    return row.frame;
  }

  /**
   * One icon tile: the whole tile is the Open button, "Open <number> <title>" (spec 05-shell §6.1),
   * with the type's icon view or the shell's default icon, and with `chrome.openGlyph` `Maximize2`
   * in its corner (spec 05-shell §4.1, decision 208), wired by `#wireOpener`. `wired` gets its drag
   * wiring and the icon view's unmount.
   */
  #iconTile(
    node: CardNode,
    number: string,
    wired: (drag: { readonly refresh: () => void; readonly dispose: () => void }) => void,
  ): HTMLElement {
    const config = this.#config;
    const { strings } = config;
    const shown = shownNumber(config, node, number);
    const why = this.#openWhy(node);
    const iconBox = h(
      "span",
      { "data-icon-box": "", class: cardIconBox },
      iconElement(typeIconRef(node), this.#iconResolver, 20),
    );
    const fallback = h(
      "span",
      { "data-chlorofil-card": node.id, "data-size": "icon", class: ICON_VIEW_BOX },
      iconBox,
      h(
        "span",
        { class: cardIconText, title: iconTooltip(shown, node.title) },
        h("span", { class: cardIconClamp }, node.title),
      ),
    );
    const iconBadge = this.#badgeOf(node);
    const button = h(
      "button",
      {
        type: "button",
        "data-chlorofil-card": node.id,
        title: why,
        class: cardIconButton,
      },
      fallback,
      config.chrome.openGlyph
        ? h(
            "span",
            {
              "aria-hidden": "true",
              "data-icon-open": "",
              title: why ? `${strings.open}: ${why}` : strings.open,
              class:
                "absolute right-0 top-0 rounded-sm p-0.5 text-muted-foreground transition-colors group-hover:text-accent-foreground",
            },
            iconElement({ name: "maximize-2" }, this.#iconResolver, 12),
          )
        : null,
      ...(iconBadge
        ? [
            h(
              "span",
              {
                "data-summary-badge": "",
                title: iconBadge.text,
                class: cn(summaryBadge, summaryBadgeTone[iconBadge.tone], "absolute left-0 top-0"),
              },
              iconBadge.text,
            ),
          ]
        : []),
    );
    const stopIcon = this.#mountIconView(node.id, iconViewOf(node), fallback);
    wired({ refresh: () => undefined, dispose: stopIcon });
    const cell = h("div", { class: cn(cardIconCell, focusRing, dragSourceFaded) }, button);
    this.#wireOpener(
      node,
      shown,
      why,
      { button, frame: cell, tint: cell, trashClasses: childDangerRing, icon: iconBox },
      wired,
    );
    return cell;
  }

  /**
   * A type's own icon view (spec 02-card-types §2.1 `views.icon`) in place of the shell's default
   * icon `fallback`, through the shared mount loop into a container `data-size="icon"`. The default
   * shows while a lazy view loads and in place of one that fails (the 72px cell has no room for the
   * render failure, rule 5); the failure still reaches `onError`. Returns the unmount.
   */
  #mountIconView(
    id: string,
    lazy: Lazy<CardView<IconContext>> | undefined,
    fallback: HTMLElement,
  ): () => void {
    const store = this.#store;
    const registry = this.#commands;
    if (!lazy || !store || !registry) return () => undefined;
    let live = true;
    let stop = (): void => undefined;
    const host = {
      store,
      registry,
      dev: import.meta.env.DEV,
      onViewError: (error: unknown, info: ErrorInfo) =>
        this.dispatchEvent(
          new CustomEvent(VIEW_ERROR_EVENT, {
            bubbles: true,
            composed: true,
            detail: { error, ...info },
          }),
        ),
      mountLayout: () => NO_CHILDREN,
      mountChildIcons: () => NO_CHILDREN,
    };
    const run = (view: CardView<IconContext>) => {
      const box = h("span", { class: "contents" });
      fallback.replaceWith(box);
      stop = mountCardView({
        host,
        id,
        size: "icon",
        view,
        box,
        className: ICON_VIEW_BOX,
        onError: () => {
          stop();
          if (box.isConnected) box.replaceWith(fallback);
        },
      });
    };
    const ready = loadedView(lazy);
    if (ready) run(ready);
    else {
      loadView(lazy).then(
        (view) => {
          if (live) run(view);
        },
        (error: unknown) => {
          if (live) reportViewError(host, error, id, "icon");
        },
      );
    }
    return () => {
      live = false;
      stop();
    };
  }

  /**
   * Open = zoom in (spec 05-shell §4.8), the stage controller's: a zoom from `from` to the stage
   * body: this tile (its host element, for an icon too), or an `icons` layout cell on the stage
   * (decision 209). A card outside a stage calls `workspace.nav.focus` (a link card on its target,
   * spec 04-facts-query §6).
   */
  #open(id: string, from: Element = this): void {
    const control = this.#stageControl();
    if (control) {
      control.open(id, from);
      return;
    }
    const tree = this.#store?.getState().tree;
    const args = tree && openArgs(tree, id);
    if (args) this.#call("workspace.nav.focus", args);
  }

  /**
   * The stage end of a zoom view transition: the stage body under the title bar, so the bar (which
   * stays in place) is not part of the morphing snapshot; the frame while there is no body.
   */
  #zoomEnd(): Element | null {
    return this.#frame?.querySelector("[data-stage-body]") ?? this.#frame;
  }

  /**
   * The controller of the stage this card is in: the one the shell gave the stage card, else one
   * the stage card makes from its store and commands (never started: its zooms need no watch);
   * null outside a stage.
   */
  #stageControl(): StageController | null {
    const stage = this.#stageCard();
    if (!stage) return null;
    if (stage.#stageController) return stage.#stageController;
    const store = stage.#store;
    const registry = stage.#commands;
    if (!store || !registry) return null;
    stage.#ownStageController ??= createStageController(
      { store, registry },
      { page: stage.stagePage },
    );
    return stage.#ownStageController;
  }

  /**
   * The stage card this card is in (a tile's, through the shadow roots), or this card as the stage.
   */
  #stageCard(): ChlorofilCard | null {
    if (this.hasAttribute("stage")) return this;
    let root = this.getRootNode();
    while (root instanceof ShadowRoot) {
      const host = root.host;
      if (host instanceof ChlorofilCard && host.hasAttribute("stage")) return host;
      root = host.getRootNode();
    }
    return null;
  }

  #call(tool: string, args: JsonObject): void {
    void this.#commands?.callTool(tool, args, "ui");
  }
}

/** The attributes `tileHandleAttrs` may write on a resize handle. */
const HANDLE_ATTRS = [
  "tabindex",
  "role",
  "aria-label",
  "aria-valuetext",
  "aria-valuenow",
  "aria-valuemin",
  "aria-valuemax",
  "aria-keyshortcuts",
  "aria-hidden",
];

/** A span as the tile's `data-tile-span` writes it: "2x3". */
function spanText(span: TileSpan): string {
  return `${span.cols}x${span.rows}`;
}
