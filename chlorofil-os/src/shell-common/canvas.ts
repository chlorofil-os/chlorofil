/**
 * The `canvas` layout in the shells (decisions 254–256, spec 05-shell §1.7), framework-free and
 * shared by all of them: the drawn model (core `canvasPlacements` over the tiles' resolved spans,
 * the frame's track counts, each tile's placement properties and attributes), whether a tile shows
 * its move handle, and the handle's behaviour, attached once per canvas frame by event delegation
 * (`attachCanvas`): a pointer drag moves the tile frame by whole cells and the release makes one
 * `workspace.card.setPosition`, Escape cancels, arrows step one cell and Shift+arrows four. A shell
 * draws the frame (`canvasFrame`, `canvasFrameStyle`), one `canvasItem` per tile around its
 * thumbnail and, where `canvasMovable`, a `canvasMoveHandle` button with `canvasHandleAttrs`.
 */
import {
  CANVAS_MAX,
  canvasExtent,
  type CanvasPlacement,
  canvasPlacements,
  canvasPositionsOf,
  type CardLayoutOptions,
  type CardNode,
  type CommandRegistry,
  isPlainObject,
  type LayoutSpec,
  selectNode,
  type TileConfig,
  type TileGrid,
  type WorkspaceState,
} from "@/core";
import { fill, type ShellStrings } from "./strings";
import { gridGeometryOf } from "./tileResize";
import { gridStyleOf, tileGridFor, tileSpanIn, tileSpanStyleOf } from "./tiles";

/** The tool a move calls. */
export const CANVAS_MOVE_TOOL = "workspace.card.setPosition";

/** The attribute on a canvas tile's frame (its card id); `data-moving="true"` while it moves. */
export const CANVAS_ITEM_ATTR = "data-canvas-item";

/** The attribute on a canvas tile's move handle (its card id). */
export const CANVAS_MOVE_ATTR = "data-canvas-move";

/** How many cells Shift+arrow steps. */
export const CANVAS_BIG_STEP = 4;

/** A canvas tile as drawn: its card and its placement. */
export interface CanvasTile {
  readonly node: CardNode;
  readonly placement: CanvasPlacement;
}

/** A canvas as drawn: its tiles in tree order, the grid they are in, the frame's properties. */
export interface CanvasModel {
  readonly tiles: readonly CanvasTile[];
  readonly grid: TileGrid;
  readonly style: Record<string, string>;
}

/**
 * The canvas of `nodes` (the container's live non-leaf children, in order) under `options`: each
 * tile's span (core `resolveTileSpan`, no column fit) and placement, and the frame's track counts,
 * the content's extent plus the mount's `maxCols` / `maxRows` (decision 256).
 */
export function canvasModel(
  nodes: readonly CardNode[],
  config: TileConfig,
  options: CardLayoutOptions | undefined,
): CanvasModel {
  const grid = tileGridFor("canvas", options);
  const placements = canvasPlacements(
    nodes.map((node) => ({ id: node.id, span: tileSpanIn(node, config, grid, undefined) })),
    canvasPositionsOf(options),
  );
  const extent = canvasExtent(placements);
  return {
    tiles: nodes.flatMap((node, i) => {
      const placement = placements[i];
      return placement ? [{ node, placement }] : [];
    }),
    grid,
    style: {
      ...gridStyleOf(options),
      "--chlorofil-canvas-cols": String(extent.cols + config.maxCols),
      "--chlorofil-canvas-rows": String(extent.rows + config.maxRows),
    },
  };
}

/**
 * The options a canvas of card `ownerId` draws with: `spec`'s, with `positions` read off the card's
 * data now, as the container's view does not remount its layout for a move (decision 256).
 */
export function canvasOptions(
  state: WorkspaceState,
  ownerId: string,
  spec: LayoutSpec,
): CardLayoutOptions | undefined {
  const data = selectNode(state.tree, ownerId)?.data;
  const live = isPlainObject(data) ? data["layoutOptions"] : undefined;
  const positions = isPlainObject(live) ? live["positions"] : undefined;
  if (positions === spec.options?.positions) return spec.options;
  const { positions: _stale, ...rest } = spec.options ?? {};
  return positions === undefined ? rest : { ...rest, positions: canvasPositionsOf(live) };
}

/** The inline properties of a canvas tile's frame: its grid lines, span and stacking. */
export function canvasItemStyle(placement: CanvasPlacement): Record<string, string> {
  return {
    "--chlorofil-canvas-col": String(placement.x + 1),
    "--chlorofil-canvas-row": String(placement.y + 1),
    "--chlorofil-canvas-z": String(placement.z),
    ...tileSpanStyleOf(placement.span),
  };
}

/** The attributes of a canvas tile's frame: its card, its drawn position, auto-placed or not. */
export function canvasItemAttrs(placement: CanvasPlacement): Record<string, string> {
  return {
    [CANVAS_ITEM_ATTR]: placement.id,
    "data-canvas-x": String(placement.x),
    "data-canvas-y": String(placement.y),
    "data-canvas-z": String(placement.z),
    ...(placement.stored ? {} : { "data-canvas-auto": "" }),
  };
}

/** Whether card `id`'s canvas tile shows a move handle: the registry takes its `setPosition`. */
export function canvasMovable(registry: CommandRegistry, id: string): boolean {
  return registry.checkCall(CANVAS_MOVE_TOOL, { cardId: id }, "ui") === true;
}

/** The position text of a placement, 1-based ("column 3, row 2"). */
function positionText(strings: ShellStrings, x: number, y: number): string {
  return fill(strings.tilePositionText, { x: x + 1, y: y + 1 });
}

/**
 * The move handle's attributes: a button named "Move {title}" (`moveTile`), its position as the
 * description, with the arrow shortcuts; never a card drag (`data-no-drag`).
 */
export function canvasHandleAttrs(
  strings: ShellStrings,
  title: string,
  placement: CanvasPlacement,
): Record<string, string> {
  return {
    type: "button",
    [CANVAS_MOVE_ATTR]: placement.id,
    "data-no-drag": "",
    "aria-label": fill(strings.moveTile, { title }),
    "aria-description": positionText(strings, placement.x, placement.y),
    "aria-keyshortcuts":
      "ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown",
  };
}

/** The cell the arrow `key` steps to from `x`, `y` (`big` with Shift), held at 0–999; or none. */
export function stepCanvasCell(
  x: number,
  y: number,
  key: string,
  big: boolean,
): { readonly x: number; readonly y: number } | undefined {
  const steps: Readonly<Record<string, readonly [number, number]>> = {
    ArrowRight: [1, 0],
    ArrowLeft: [-1, 0],
    ArrowDown: [0, 1],
    ArrowUp: [0, -1],
  };
  const step = steps[key];
  if (!step) return undefined;
  const n = big ? CANVAS_BIG_STEP : 1;
  return { x: clampCell(x + step[0] * n), y: clampCell(y + step[1] * n) };
}

const clampCell = (value: number) => Math.min(CANVAS_MAX, Math.max(0, Math.round(value)));

/** What a canvas needs: the registry its moves call and the strings of the handle's position. */
export interface CanvasDeps {
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
}

/**
 * Wires the move handles inside the canvas `frame` (by delegation, so tiles drawn later count);
 * returns the function that removes the listeners and cancels a running move.
 */
export function attachCanvas(frame: HTMLElement, deps: CanvasDeps): () => void {
  let move: {
    readonly id: string;
    readonly handle: HTMLElement;
    readonly item: HTMLElement;
    readonly px: number;
    readonly py: number;
    readonly x: number;
    readonly y: number;
    readonly pitchX: number;
    readonly pitchY: number;
    readonly text: string | null;
    to: { x: number; y: number };
  } | null = null;
  const handleOf = (e: Event) => {
    const target = e.composedPath()[0];
    if (!(target instanceof Element)) return null;
    const handle = target.closest<HTMLElement>(`[${CANVAS_MOVE_ATTR}]`);
    return handle && frame.contains(handle) ? handle : null;
  };
  const cellOf = (item: HTMLElement) => ({
    x: Number(item.getAttribute("data-canvas-x")) || 0,
    y: Number(item.getAttribute("data-canvas-y")) || 0,
  });
  const commit = (id: string, x: number, y: number) =>
    void deps.registry.callTool(CANVAS_MOVE_TOOL, { cardId: id, x, y }, "ui");
  const end = (save: boolean) => {
    const m = move;
    if (!m) return;
    move = null;
    frame.ownerDocument.removeEventListener("keydown", onEscape, true);
    m.item.style.removeProperty("transform");
    m.item.removeAttribute("data-moving");
    m.handle.removeAttribute("data-moving");
    if (m.text !== null) m.handle.setAttribute("aria-description", m.text);
    if (save && (m.to.x !== m.x || m.to.y !== m.y)) commit(m.id, m.to.x, m.to.y);
  };
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !move) return;
    e.preventDefault();
    e.stopPropagation();
    end(false);
  };
  const onDown = (e: PointerEvent) => {
    const handle = handleOf(e);
    if (!handle || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const item = handle.closest<HTMLElement>(`[${CANVAS_ITEM_ATTR}]`);
    const id = handle.getAttribute(CANVAS_MOVE_ATTR);
    if (!item || !id) return;
    const geometry = gridGeometryOf(frame);
    const from = cellOf(item);
    move = {
      id,
      handle,
      item,
      px: e.clientX,
      py: e.clientY,
      ...from,
      pitchX: geometry.column + geometry.columnGap,
      pitchY: geometry.row + geometry.rowGap,
      text: handle.getAttribute("aria-description"),
      to: from,
    };
    handle.setPointerCapture(e.pointerId);
    handle.focus({ preventScroll: true });
    item.setAttribute("data-moving", "true");
    handle.setAttribute("data-moving", "true");
    frame.ownerDocument.addEventListener("keydown", onEscape, true);
  };
  const onMove = (e: PointerEvent) => {
    const m = move;
    if (!m) return;
    e.stopPropagation();
    const to = {
      x: clampCell(m.x + (e.clientX - m.px) / m.pitchX),
      y: clampCell(m.y + (e.clientY - m.py) / m.pitchY),
    };
    if (to.x === m.to.x && to.y === m.to.y) return;
    m.to = to;
    m.item.style.transform = `translate(${(to.x - m.x) * m.pitchX}px, ${(to.y - m.y) * m.pitchY}px)`;
    m.handle.setAttribute("aria-description", positionText(deps.strings, to.x, to.y));
  };
  const onUp = (e: PointerEvent) => {
    if (move) e.stopPropagation();
    end(true);
  };
  const onCancel = () => end(false);
  const onClick = (e: Event) => {
    if (handleOf(e)) e.stopPropagation();
  };
  const onDragStart = (e: Event) => {
    if (!handleOf(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onKey = (e: KeyboardEvent) => {
    const handle = handleOf(e);
    if (!handle || move || e.altKey || e.ctrlKey || e.metaKey) return;
    const item = handle.closest<HTMLElement>(`[${CANVAS_ITEM_ATTR}]`);
    const id = handle.getAttribute(CANVAS_MOVE_ATTR);
    if (!item || !id) return;
    const from = cellOf(item);
    const to = stepCanvasCell(from.x, from.y, e.key, e.shiftKey);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    if (to.x !== from.x || to.y !== from.y) commit(id, to.x, to.y);
  };
  const listeners: [string, EventListener][] = [
    ["pointerdown", onDown as EventListener],
    ["pointermove", onMove as EventListener],
    ["pointerup", onUp as EventListener],
    ["pointercancel", onCancel],
    ["lostpointercapture", onCancel],
    ["click", onClick],
    ["dblclick", onClick],
    ["dragstart", onDragStart],
    ["keydown", onKey as EventListener],
  ];
  for (const [name, listener] of listeners) frame.addEventListener(name, listener);
  return () => {
    end(false);
    for (const [name, listener] of listeners) frame.removeEventListener(name, listener);
  };
}
