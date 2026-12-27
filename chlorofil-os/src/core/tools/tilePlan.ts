/**
 * `workspace.card.setTile` worked out on a state (decisions 214, 257, 260; spec 07-commands): the
 * span, shape and breakpoint asked for checked against the card, its parent's grid and the mount's
 * `tiles`, and the actions that store them where `tiles.storage` keeps them. Pure, no DOM.
 */
import { jsonEqual } from "../jsonSchema";
import type { CardId, CardNode, Stamp, WorkspaceState } from "../model";
import { isRefusal, type Refusal, refuse } from "../refusal";
import { dataValid, getCardType } from "../registry";
import { editProblem } from "../rules";
import { selectParent } from "../selectors";
import {
  BASE_BREAKPOINT,
  clampTileSpan,
  isKnownBreakpoint,
  isTileSpan,
  requestedTileSpan,
  resolveTileShape,
  type ResolvedTileLimits,
  sameTileOverride,
  spanFits,
  spanLayerOf,
  spansHonoured,
  type TileConfig,
  type TileGrid,
  tileGridOf,
  tileLimits,
  type TileOverride,
  type TileShape,
  tileShapesOf,
  type TileSpan,
  type TileSpanLayer,
  tileSpanLayerOf,
  typeTileShape,
  typeTileSpan,
  withChildShape,
  withChildSpan,
} from "../tiles";
import type { WorkspaceAction } from "../workspace";
import { cardOrReason } from "./common";

/** What a `setTile` call asks for: either axis, a shape, the breakpoint it writes. */
export interface TileAsk {
  readonly cols?: number | undefined;
  readonly rows?: number | undefined;
  readonly shape?: TileShape | undefined;
  readonly breakpoint?: string | undefined;
}

/**
 * A worked-out `setTile`: the actions, in order (none when nothing changes), and what the tile then
 * resolves to at the breakpoint written.
 */
export interface TilePlan {
  readonly actions: readonly WorkspaceAction[];
  readonly span: TileSpan;
  readonly shape: TileShape;
  readonly breakpoint: string;
}

/** `layer` with `span` written at `breakpoint`: its base at `base`, else its `bp` entry. */
function writeSpan(layer: TileOverride, span: TileSpan, breakpoint: string): TileOverride {
  const { cols, rows } = span;
  if (breakpoint === BASE_BREAKPOINT) return { ...layer, cols, rows };
  return { ...layer, bp: { ...layer.bp, [breakpoint]: { cols, rows } } };
}

/** `layer` without its entry at `breakpoint` (`bp` dropped once empty). */
function dropBreakpoint(layer: TileOverride, breakpoint: string): TileOverride {
  const { [breakpoint]: _gone, ...rest } = layer.bp ?? {};
  const { bp: _bp, ...bare } = layer;
  return Object.keys(rest).length > 0 ? { ...bare, bp: rest } : bare;
}

/** What a call changes on one layer: a span to write, a span reset, a shape. */
interface LayerEdit {
  readonly span: TileSpan | undefined;
  readonly reset: boolean;
  readonly shape: TileShape | undefined;
  readonly breakpoint: string;
}

/**
 * The card's override after `edit` (decisions 214, 257, 260): a span written at the breakpoint (a
 * card without an override starting from the layer below, so its other spans stay); a reset at a
 * name drops that entry, at `base` the whole span (a set shape stays, over the layer below's
 * spans); a shape equal to the one below is not stored, and an override left equal to the layer
 * below goes.
 */
function nextOverride(
  existing: TileOverride | undefined,
  below: TileSpanLayer,
  belowShape: TileShape,
  edit: LayerEdit,
): TileOverride | undefined {
  const start = () => spanLayerOf(below);
  let layer = existing;
  if (edit.span) layer = writeSpan(layer ?? start(), edit.span, edit.breakpoint);
  else if (edit.reset && edit.breakpoint === BASE_BREAKPOINT) {
    layer = layer?.shape ? { ...start(), shape: layer.shape } : undefined;
  } else if (edit.reset) layer = layer && dropBreakpoint(layer, edit.breakpoint);
  if (edit.shape === undefined) return layer;
  if (edit.shape !== belowShape) return { ...(layer ?? start()), shape: edit.shape };
  if (!layer?.shape) return layer;
  const { shape: _shape, ...rest } = layer;
  return sameTileOverride(rest, start()) ? undefined : rest;
}

/** A `childSpans` entry after `edit`: as `nextOverride`, without shapes. */
function nextChildSpan(
  entry: TileSpanLayer | undefined,
  below: TileSpanLayer,
  edit: LayerEdit,
): TileSpanLayer | undefined {
  if (edit.span) return writeSpan(entry ?? spanLayerOf(below), edit.span, edit.breakpoint);
  if (!edit.reset) return entry;
  return edit.breakpoint === BASE_BREAKPOINT
    ? undefined
    : entry && dropBreakpoint(entry, edit.breakpoint);
}

/** Why `asked` cannot be set within `limits`, as `invalidArguments` `{ details }`. */
function outsideLimits(cardId: CardId, asked: TileSpan, limits: ResolvedTileLimits): Refusal {
  const { min, max } = limits;
  const range = `${min.cols}×${min.rows}–${max.cols}×${max.rows}`;
  const details = `${asked.cols}×${asked.rows} is outside ${range}${limits.allowed ? " or not an allowed size" : ""}`;
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details, cardId });
}

/** `details` as an `invalidArguments` refusal for `cardId`. */
function invalid(cardId: CardId, details: string): Refusal {
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details, cardId });
}

/**
 * `workspace.card.setTile` worked out on `state` (decisions 214, 257, 260): the actions that store
 * the span, shape or reset where `tiles.storage` keeps them (none when it is already so) and what
 * the tile then resolves to; or the refusal: the card missing or the root (`notResizable`), in a
 * bin or locked, the parent locked when it stores them, a type with `resizable: false`
 * (`notResizable`), a parent whose grid does not honour spans (`layoutFixed`), a span outside the
 * resolved limits, a shape outside the type's `tileShapes` or an unknown breakpoint
 * (`invalidArguments`), a parent whose data cannot take the entry (`notEditable`). The breakpoint
 * is the one asked for, else `active(cardId)` (the shell's grid, only with breakpoints
 * configured), else `base`; a `canvas` grid is always `base` (G7). Stored in the parent, the card's
 * own override, which comes first (decision 211) and would hide the parent's entries, moves into
 * them.
 */
export function planTile(
  state: WorkspaceState,
  tiles: TileConfig,
  cardId: CardId,
  ask: TileAsk,
  stamp: Stamp,
  active?: (cardId: CardId) => string | undefined,
): TilePlan | Refusal {
  const node = cardOrReason(state, cardId);
  if (isRefusal(node)) return node;
  const parent = selectParent(state.tree, cardId);
  if (!parent) return refuse("notResizable", "The workspace root has no tile", { cardId });
  const editable = editProblem(state.tree, cardId);
  if (editable !== true) return editable;
  const def = getCardType(node.type);
  if (def?.resizable === false) {
    return refuse("notResizable", "This card's tile cannot be resized", { cardId });
  }
  const grid = tileGridOf(parent);
  if (!spansHonoured(tiles, grid)) {
    const reason = "Tiles in this card have a fixed size";
    return refuse("layoutFixed", reason, { cardId, parentId: parent.id });
  }
  if (ask.breakpoint !== undefined && !isKnownBreakpoint(tiles, ask.breakpoint)) {
    const names = [BASE_BREAKPOINT, ...tiles.breakpoints.map((b) => b.name)].join(", ");
    return invalid(cardId, `breakpoint ${ask.breakpoint} is not one of ${names}`);
  }
  const shapes = tileShapesOf(def);
  if (ask.shape !== undefined && !shapes.includes(ask.shape)) {
    return invalid(cardId, `shape ${ask.shape} is not one of ${shapes.join(", ")}`);
  }
  const shown = tiles.breakpoints.length > 0 ? active?.(cardId) : undefined;
  const breakpoint =
    grid.layout === "canvas"
      ? BASE_BREAKPOINT
      : (ask.breakpoint ?? (shown && isKnownBreakpoint(tiles, shown) ? shown : BASE_BREAKPOINT));
  const at = (g: TileGrid): TileGrid => ({ ...g, breakpoint });
  const limits = tileLimits(def, tiles, at(grid));
  const asking = ask.cols !== undefined || ask.rows !== undefined;
  const current = clampTileSpan(requestedTileSpan(node, def, at(grid), tiles), limits);
  const asked = { cols: ask.cols ?? current.cols, rows: ask.rows ?? current.rows };
  if (asking && !spanFits(asked, limits)) return outsideLimits(cardId, asked, limits);
  const edit: LayerEdit = {
    span: asking ? asked : undefined,
    reset: !asking && ask.shape === undefined,
    shape: ask.shape,
    breakpoint,
  };
  const plan = (n: CardNode, g: TileGrid, actions: readonly WorkspaceAction[] = []): TilePlan => ({
    actions,
    span: clampTileSpan(requestedTileSpan(n, def, at(g), tiles), limits),
    shape: resolveTileShape(n, def, tiles, g),
    breakpoint,
  });
  const { tile: _tile, ...bare } = node;
  if (tiles.storage === "card") {
    const below = tileSpanLayerOf(bare, def, grid);
    const tile = nextOverride(node.tile, below, resolveTileShape(bare, def, tiles, grid), edit);
    const after = tile ? { ...bare, tile } : bare;
    if (sameTileOverride(node.tile, tile)) return plan(after, grid);
    return plan(after, grid, [{ type: "setTile", id: cardId, tile, stamp }]);
  }
  const parentEditable = editProblem(state.tree, parent.id);
  if (parentEditable !== true) return parentEditable;
  const own = node.tile;
  const clear: WorkspaceAction[] = own
    ? [{ type: "setTile", id: cardId, tile: undefined, stamp }]
    : [];
  const entry = own ?? grid.options?.childSpans?.[cardId];
  const span = nextChildSpan(isTileSpan(entry) ? entry : undefined, typeTileSpan(def), edit);
  let data = withChildSpan(parent.data, cardId, span);
  const shape = ask.shape ?? (own?.shape && shapes.includes(own.shape) ? own.shape : undefined);
  if (shape !== undefined) {
    data = withChildShape(data, cardId, shape === typeTileShape(def) ? undefined : shape);
  }
  const after = tileGridOf({ ...parent, data });
  if (jsonEqual(data, parent.data)) return plan(bare, after, clear);
  const parentDef = getCardType(parent.type);
  if (!parentDef || !dataValid(parentDef, data)) {
    const reason = "This card's parent cannot keep tile sizes";
    return refuse("notEditable", reason, { cardId, parentId: parent.id });
  }
  return plan(bare, after, [{ type: "setData", id: parent.id, data, stamp }, ...clear]);
}
