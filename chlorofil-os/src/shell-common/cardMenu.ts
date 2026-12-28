/**
 * The card menu's items (spec 05-shell §3) as every shell draws them. Framework-free: each item carries a lucide icon name, its
 * `canCall` reason and what choosing it does; the shell draws the menu (APG menu pattern).
 */
import {
  BASE_BREAKPOINT,
  capabilitiesOf,
  getCardType,
  gridBreakpoint,
  isTileSpan,
  resolveTileShape,
  resolveTileSpan,
  sameSpan,
  type TileShape,
  tileShapesOf,
  selectDockSlot,
  selectParent,
  spanFits,
  spansHonoured,
  type TileConfig,
  tileGridOf,
  tileLimits,
  type CardId,
  type CardNode,
  type CommandRegistry,
  type ControlAction,
  type IconRef,
  type JsonObject,
  type RefusalCode,
  ROOT_ID,
  selectArchiveOwner,
  selectInBin,
  selectSummary,
  type WorkspaceState,
} from "@/core";
import type { WatchState } from "@/core/notifications";
import { deleteToolFor, isHidden, refusalCode, toolReason } from "./controls";
import { fill, type ShellStrings } from "./strings";
import { bulkItems } from "./selection";
import type { PickerRequest } from "./tools/ui";
import { menuEntries } from "./typeEntries";
import { WATCH_TOOL, watchItems } from "./watches";

/** One menu item: `disabledReason` set = disabled for now, with that reason (decision 67a). */
export interface CardMenuItem {
  readonly kind: "item";
  readonly key: string;
  readonly label: string;
  /** A lucide icon name (kebab-case); none on the Size submenu's items. */
  readonly icon?: string;
  /** A type entry's own icon (spec 02-card-types §2.7), in place of `icon`. */
  readonly iconRef?: IconRef;
  readonly destructive?: boolean;
  readonly role?: "menuitem" | "menuitemcheckbox" | "menuitemradio";
  readonly checked?: boolean;
  /** A second line under the label (a Size preset's span). */
  readonly description?: string;
  /**
   * A submenu (spec 05-shell §3.2): choosing the item, or Right on it, opens it instead of running
   * `onSelect`; choosing one of its items closes both menus.
   */
  readonly submenu?: { readonly label: string; readonly entries: readonly CardMenuEntry[] };
  /** The key of a Ctrl/Cmd chord: the shell shows its hint and `aria-keyshortcuts`. */
  readonly modKey?: string;
  readonly disabledReason: string | null;
  readonly onSelect: () => void;
}

export type CardMenuEntry = CardMenuItem | { readonly kind: "separator"; readonly key: string };

/** What the items do beyond a plain `ui` registry call: the shell's own flows. */
export interface CardMenuActions {
  /** Open (spec 05-shell §2.1): the card, or a link card's target. */
  readonly open: (id: CardId) => void;
  readonly beginRename: (id: CardId) => void;
  /** `ui.share.open` (L4). */
  readonly openShare: (id: CardId) => void;
  /** `workspace.share.copyLink`, with the shell's fallback when the clipboard is unavailable. */
  readonly share: (id: CardId) => void;
  /** Copies the card's UUID to the clipboard (no state change, no tool). */
  readonly copyId: (id: CardId) => void;
  readonly openPicker: (request: PickerRequest) => void;
  readonly duplicate: (id: CardId) => void;
  readonly openSettings: (id: CardId) => void;
  /** The History dialog of the card (spec 07-commands §7.3, decision 162). */
  readonly openHistory: (id: CardId) => void;
  /** The spec 05-shell §4.6 confirmation when needed, then the delete (or the trash). */
  readonly requestDelete: (id: CardId) => void;
}

/** The state the menu of one card reads. */
export interface CardMenuInput {
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
  readonly tree: CardNode;
  readonly node: CardNode;
  /** The stage card: no Open on it. */
  readonly focusId: CardId;
  readonly pinned: readonly CardId[];
  /** Opened on a Pinned row: Move up / Move down. */
  readonly pinnedRow: boolean;
  /**
   * In a shell with the dock (spec 05-shell §1.4): the card's id while it is docked in the side
   * slot (any tab of its dock card, decision 247), else null; `undefined` = no dock items.
   */
  readonly docked?: CardId | null;
  /**
   * The same for the bottom slot, in a shell with one (decision 239); `undefined` = no bottom
   * items.
   */
  readonly bottomDocked?: CardId | null;
  readonly watches: WatchState;
  /**
   * `ui.share.open` is registered (an L4 backend, spec 06-persistence-sync §9.3): Share… instead of
   * Copy link.
   */
  readonly shareOpens: boolean;
  /**
   * The card's UUID shows (`showsCardId`: `chrome.cardIds`, the type's `display.cardId`): Copy card
   * ID.
   */
  readonly cardIdShown: boolean;
  /** The mount option `tiles` resolved (decision 212): the Size submenu; absent = none. */
  readonly tiles?: TileConfig;
  /**
   * The active breakpoint of the grid the card's tile is in (decision 260, shell-common
   * `tileBreakpointOf`); absent = `base`. Read only with `tiles.breakpoints`.
   */
  readonly breakpoint?: string | undefined;
}

/**
 * The decision-67 control behind each item key; Move up / down follow Pin, Copy link (at L4
 * "Share…", spec 05-shell §3) Share.
 */
const CONTROL_OF: Readonly<Record<string, ControlAction>> = {
  open: "open",
  rename: "rename",
  pin: "pin",
  up: "pin",
  down: "pin",
  link: "share",
  move: "move",
  duplicate: "copy",
  settings: "settings",
  delete: "delete",
};

/** The wording key of each shape's Size submenu item (decision 257). */
const SHAPE_LABEL = {
  rect: "tileShapeRect",
  circle: "tileShapeCircle",
  pill: "tileShapePill",
  hexagon: "tileShapeHexagon",
} as const satisfies Readonly<Record<TileShape, keyof ShellStrings>>;

type ItemExtras = Partial<Omit<CardMenuItem, "kind" | "key" | "label">>;

/** The item that calls `tool` with `args`, unless `extras` say what choosing it does. */
type ItemMaker = (
  key: string,
  label: string,
  tool: string,
  args: JsonObject,
  extras?: ItemExtras,
) => CardMenuItem;

function itemMaker(registry: CommandRegistry, strings: ShellStrings): ItemMaker {
  return (key, label, tool, args, extras) => ({
    kind: "item",
    key,
    label,
    disabledReason: toolReason(registry, strings, tool, args),
    onSelect: () => void registry.callTool(tool, args, "ui"),
    ...extras,
  });
}

const separator = (key: string): CardMenuEntry => ({ kind: "separator", key });

/**
 * The Size submenu of `input.node` (decision 214, spec 05-shell §3.1): one `menuitemradio` per
 * `tiles.presets` entry the card may take (within its type's `tileSpans` and the container's, the
 * mount's and the breakpoint's maxima), checked on the span it resolves to, each a
 * `workspace.card.setTile` call; "Reset to default" (`setTile` without a span) only while an
 * override exists where `tiles.storage` keeps it (`CardNode.tile`, or the parent's `childSpans`
 * entry; with breakpoints, its entry at the active one or its base there); with two or more
 * `tileShapes` (decision 257) a separator and one `menuitemradio` per shape, checked on the
 * resolved shape, each `setTile {cardId, shape}`. With `tiles.breakpoints` (decision 260) every
 * call carries the grid's active `breakpoint` and the Size item reads "For this width". None when
 * `tiles.resize.menu` is off, no preset fits, the card is the root or in a bin, its type has
 * `resizable: false`, or its parent's grid does not honour spans (`scope`, the docked scope,
 * `spans: "off"`). A refusal of the reset call (a locked card) disables the item with its reason.
 */
function sizeItem(input: CardMenuInput, binned: boolean, item: ItemMaker): CardMenuEntry[] {
  const { strings, tree, node, tiles, docked } = input;
  if (!tiles?.resize.menu || binned) return [];
  const parent = selectParent(tree, node.id);
  const def = getCardType(node.type);
  if (!parent || def?.resizable === false) return [];
  const responsive = tiles.breakpoints.length > 0;
  const plain = {
    ...tileGridOf(parent),
    ...(docked !== undefined && selectDockSlot({}, parent.id, tree) !== undefined
      ? { docked: true }
      : {}),
  };
  const grid = responsive && input.breakpoint ? { ...plain, breakpoint: input.breakpoint } : plain;
  if (!spansHonoured(tiles, grid)) return [];
  const limits = tileLimits(def, tiles, grid);
  const presets = tiles.presets.filter((preset) => spanFits(preset, limits));
  if (presets.length === 0) return [];
  const cardId = node.id;
  const breakpoint = gridBreakpoint(tiles, grid);
  const at: JsonObject = { cardId, ...(responsive ? { breakpoint } : {}) };
  const setTile = (key: string, label: string, args: JsonObject, extras?: ItemExtras) =>
    item(key, label, "workspace.card.setTile", { ...at, ...args }, extras);
  const current = resolveTileSpan(node, def, tiles, grid);
  const layer = tiles.storage === "card" ? node.tile : grid.options?.childSpans?.[cardId];
  const overridden =
    isTileSpan(layer) && (breakpoint === BASE_BREAKPOINT || layer.bp?.[breakpoint] !== undefined);
  const shapes = tileShapesOf(def);
  const shape = resolveTileShape(node, def, tiles, grid);
  const entries: CardMenuEntry[] = [
    ...presets.map((preset, i) => {
      const span = { cols: preset.cols, rows: preset.rows };
      return setTile(`size-${i}`, preset.label, span, {
        description: fill(strings.tileSpanLine, span),
        role: "menuitemradio",
        checked: sameSpan(preset, current),
      });
    }),
    ...(overridden ? [separator("size-s"), setTile("size-reset", strings.tileSizeReset, {})] : []),
    ...(shapes.length > 1
      ? [
          separator("shape-s"),
          ...shapes.map((s) =>
            setTile(
              `shape-${s}`,
              strings[SHAPE_LABEL[s]],
              { shape: s },
              {
                role: "menuitemradio",
                checked: s === shape,
              },
            ),
          ),
        ]
      : []),
  ];
  return [
    setTile(
      "size",
      strings.tileSize,
      {},
      {
        icon: "scaling",
        ...(responsive ? { description: strings.tileSizeForWidth } : {}),
        submenu: { label: fill(strings.tileSizeOf, { title: node.title }), entries },
        onSelect: () => undefined,
      },
    ),
  ];
}

/** Drops leading, trailing and repeated separators left by hidden items. */
function tidy(entries: readonly CardMenuEntry[]): CardMenuEntry[] {
  const out: CardMenuEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === "separator" && (out.length === 0 || out.at(-1)?.kind === "separator")) {
      continue;
    }
    out.push(entry);
  }
  if (out.at(-1)?.kind === "separator") out.pop();
  return out;
}

/**
 * The card menu of `input.node` (spec 05-shell §3). An item whose `canCall` fails is disabled with
 * the reason (decision 67a), or left out when the card's type never allows it or says to hide it
 * (67b, 67c), or when Move to… or Duplicate is refused with a permanent placement code (decision
 * 95; Duplicate refused `parentFull` or `singletonExists` stays, disabled). The dock items are left
 * out for a card with `canDock` off. A separator never starts or ends the list or doubles up.
 */
export function cardMenuEntries(input: CardMenuInput, actions: CardMenuActions): CardMenuEntry[] {
  const { registry, strings, tree, node, focusId, pinned, pinnedRow, docked } = input;
  const { bottomDocked } = input;
  const cardId = node.id;
  const item = itemMaker(registry, strings);
  const pinIndex = pinned.indexOf(cardId);
  const binned = !!selectInBin(tree, cardId);

  const dockItem = (bottom: boolean): CardMenuEntry[] => {
    const held = bottom ? bottomDocked : docked;
    if (held === undefined) return [];
    const key = bottom ? "dockBottom" : "dock";
    const args = bottom ? { cardId, position: "bottom" } : { cardId };
    if (held === cardId) {
      const icon = bottom ? "panel-bottom-close" : "panel-right-close";
      return [item(key, strings.undock, "ui.card.undock", args, { icon })];
    }
    if (!capabilitiesOf(node).canDock || cardId === ROOT_ID) return [];
    const label = bottom ? strings.dockToBottom : strings.dockToSide;
    const icon = bottom ? "panel-bottom" : "panel-right";
    return [item(key, label, "ui.card.dock", args, { icon })];
  };

  const all: CardMenuEntry[] = [
    ...(cardId === focusId
      ? []
      : [
          item(
            "open",
            docked === cardId || bottomDocked === cardId ? strings.showInDock : strings.open,
            "workspace.nav.focus",
            { cardId, open: true },
            { icon: "maximize-2", onSelect: () => actions.open(cardId) },
          ),
          separator("s1"),
        ]),
    item(
      "rename",
      strings.rename,
      "ui.card.beginRename",
      { cardId },
      {
        icon: "pencil",
        onSelect: () => actions.beginRename(cardId),
      },
    ),
    pinIndex === -1
      ? item("pin", strings.pinToPanel, "ui.pins.add", { cardId }, { icon: "pin" })
      : item("pin", strings.unpinFromPanel, "ui.pins.remove", { cardId }, { icon: "pin-off" }),
    ...(pinnedRow && pinIndex !== -1
      ? [
          item(
            "up",
            strings.moveUp,
            "ui.pins.move",
            { cardId, index: pinIndex - 1 },
            {
              icon: "arrow-up",
            },
          ),
          item(
            "down",
            strings.moveDown,
            "ui.pins.move",
            { cardId, index: pinIndex + 1 },
            {
              icon: "arrow-down",
            },
          ),
        ]
      : []),
    ...dockItem(false),
    ...dockItem(true),
    ...sizeItem(input, binned, item),
    separator("s2"),
    input.shareOpens
      ? item(
          "link",
          strings.shareMenu,
          "ui.share.open",
          { cardId },
          {
            icon: "share-2",
            onSelect: () => actions.openShare(cardId),
          },
        )
      : item(
          "link",
          strings.copyLink,
          "workspace.share.copyLink",
          { cardId },
          {
            icon: "link",
            onSelect: () => actions.share(cardId),
          },
        ),
    ...(input.cardIdShown
      ? [
          {
            kind: "item",
            key: "copyId",
            label: strings.copyId,
            icon: "hash",
            disabledReason: null,
            onSelect: () => actions.copyId(cardId),
          } satisfies CardMenuEntry,
        ]
      : []),
    ...watchItems(registry, strings, node, input.watches).map(
      ({ key, label, role, checked, args }) =>
        item(`watch-${key}`, label, WATCH_TOOL, args, {
          icon: key === "subtree" ? "list-tree" : args["watching"] ? "eye" : "eye-off",
          role,
          ...(checked === undefined ? {} : { checked }),
        }),
    ),
    separator("s3"),
    item(
      "move",
      strings.moveTo,
      "ui.movePicker.open",
      { cardId },
      {
        icon: "move",
        onSelect: () => actions.openPicker({ mode: "move", cardId }),
      },
    ),
    item(
      "duplicate",
      strings.duplicate,
      "workspace.card.copy",
      { cardId },
      {
        icon: "copy",
        modKey: "D",
        onSelect: () => actions.duplicate(cardId),
      },
    ),
    ...(selectArchiveOwner(tree, cardId)
      ? [
          item(
            "archive",
            strings.archive,
            "workspace.card.archive",
            { cardId },
            { icon: "archive" },
          ),
        ]
      : []),
    separator("s6"),
    ...menuEntries(registry, strings, tree, node, selectSummary(tree, cardId)).map((entry) =>
      item(`type-${entry.key}`, entry.label, entry.tool, entry.args, {
        icon: "zap",
        iconRef: entry.icon,
      }),
    ),
    separator("s5"),
    item(
      "history",
      strings.history,
      "workspace.card.history",
      { cardId },
      {
        icon: "history",
        onSelect: () => actions.openHistory(cardId),
      },
    ),
    item(
      "settings",
      strings.settings,
      "ui.settings.open",
      { cardId },
      {
        icon: "settings",
        onSelect: () => actions.openSettings(cardId),
      },
    ),
    separator("s4"),
    ...(binned
      ? [item("restore", strings.restore, "workspace.card.restore", { cardId }, { icon: "undo-2" })]
      : []),
    item(
      "delete",
      binned ? strings.deletePermanently : strings.deleteCard,
      deleteToolFor(tree, cardId),
      { cardId },
      { icon: "trash-2", onSelect: () => actions.requestDelete(cardId) },
    ),
  ];

  const codes: Readonly<Record<string, RefusalCode | undefined>> = {
    move: refusalCode(registry, "ui.movePicker.open", { cardId }),
    duplicate: refusalCode(registry, "workspace.card.copy", { cardId }),
  };
  return tidy(
    all.filter((entry) => {
      if (entry.kind !== "item") return true;
      const control = CONTROL_OF[entry.key];
      return !control || !isHidden(node, control, entry.disabledReason, codes[entry.key]);
    }),
  );
}

/**
 * The bulk menu (spec 05-shell §4.10): the card menu on a card of a multi-selection, the bulk items
 * (`shell-common/selection.ts`) of the whole selection.
 */
export function bulkMenuEntries(
  registry: CommandRegistry,
  strings: ShellStrings,
  state: WorkspaceState,
  ids: readonly CardId[],
  actions: Pick<CardMenuActions, "openPicker">,
): CardMenuEntry[] {
  return bulkItems(registry, strings, state, ids, actions).map(
    (item): CardMenuEntry => ({
      kind: "item",
      key: `bulk-${item.key}`,
      label: item.label,
      icon: typeof item.icon === "string" ? item.icon : "zap",
      ...(typeof item.icon === "string" ? {} : { iconRef: item.icon }),
      ...(item.destructive ? { destructive: true } : {}),
      disabledReason: item.disabledReason,
      onSelect: item.onSelect,
    }),
  );
}
