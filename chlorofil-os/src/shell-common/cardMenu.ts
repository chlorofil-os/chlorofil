/**
 * The card menu's items (spec 05-shell §3) as every shell draws them: Open, Rename, Pin / Unpin,
 * Move up / Move down on Pinned rows, Dock to side / Undock (a shell with the dock), Copy link (at
 * L4 "Share…"), the Size submenu (decision 214: the `tiles.presets` the card may take, Reset to
 * default), Copy card ID (`chrome.cardIds`), Watch / Stop watching and "Watch subtree"
 * (shell-common/watches.ts), Move to…, Duplicate, Archive (under an archive owner, spec 05-shell
 * §4.7), History (spec 07-commands §7.3), Settings, Restore (a bin item, decision 188), Delete
 * ("Delete permanently" on a bin item). Framework-free: each item carries a lucide icon name, its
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
import { deleteToolFor, isHidden, openRefusal, toolReason } from "./controls";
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
function sizeItem(
  input: CardMenuInput,
  binned: boolean,
  reason: (tool: string, args: JsonObject) => string | null,
  call: (tool: string, args: JsonObject) => void,
): CardMenuEntry[] {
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
  const at: JsonObject = responsive ? { breakpoint } : {};
  const current = resolveTileSpan(node, def, tiles, grid);
  const layer = tiles.storage === "card" ? node.tile : grid.options?.childSpans?.[cardId];
  const overridden =
    isTileSpan(layer) && (breakpoint === BASE_BREAKPOINT || layer.bp?.[breakpoint] !== undefined);
  const entries: CardMenuEntry[] = presets.map((preset, i) => {
    const args = { cardId, cols: preset.cols, rows: preset.rows, ...at };
    return {
      kind: "item",
      key: `size-${i}`,
      label: preset.label,
      description: fill(strings.tileSpanLine, { cols: preset.cols, rows: preset.rows }),
      role: "menuitemradio",
      checked: sameSpan(preset, current),
      disabledReason: reason("workspace.card.setTile", args),
      onSelect: () => call("workspace.card.setTile", args),
    };
  });
  if (overridden) {
    const args = { cardId, ...at };
    entries.push(
      { kind: "separator", key: "size-s" },
      {
        kind: "item",
        key: "size-reset",
        label: strings.tileSizeReset,
        disabledReason: reason("workspace.card.setTile", args),
        onSelect: () => call("workspace.card.setTile", args),
      },
    );
  }
  const shapes = tileShapesOf(def);
  if (shapes.length > 1) {
    const shape = resolveTileShape(node, def, tiles, grid);
    entries.push(
      { kind: "separator", key: "shape-s" },
      ...shapes.map((s): CardMenuEntry => {
        const args = { cardId, shape: s, ...at };
        return {
          kind: "item",
          key: `shape-${s}`,
          label: strings[SHAPE_LABEL[s]],
          role: "menuitemradio",
          checked: s === shape,
          disabledReason: reason("workspace.card.setTile", args),
          onSelect: () => call("workspace.card.setTile", args),
        };
      }),
    );
  }
  return [
    {
      kind: "item",
      key: "size",
      label: strings.tileSize,
      icon: "scaling",
      ...(responsive ? { description: strings.tileSizeForWidth } : {}),
      disabledReason: reason("workspace.card.setTile", { cardId, ...at }),
      submenu: { label: fill(strings.tileSizeOf, { title: node.title }), entries },
      onSelect: () => undefined,
    },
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
 * The card menu of `input.node`. Every item is a registry call with caller `ui` or one of
 * `actions`; an item whose `canCall` fails is disabled with the reason (decision 67a), or left
 * out when the card's type never allows it or says to hide it (67b, 67c), or when Move to… or
 * Duplicate is refused with a permanent placement code (decision 95; Duplicate refused
 * `parentFull` or `singletonExists` stays, disabled). "Dock to side" (and "Dock to bottom" in a
 * shell with the bottom slot) is left out for a card with
 * `canDock` off; on the docked card it reads "Undock". Size follows Dock (`sizeItem`). The card
 * type's (and the app's) menu entries are group 5 (spec 05-shell §3.1, §4.11). A separator never
 * starts or ends the list or doubles up.
 */
export function cardMenuEntries(input: CardMenuInput, actions: CardMenuActions): CardMenuEntry[] {
  const { registry, strings, tree, node, focusId, pinned, pinnedRow, docked } = input;
  const { bottomDocked } = input;
  const cardId = node.id;
  const reason = (tool: string, args: JsonObject) => toolReason(registry, strings, tool, args);
  const call = (tool: string, args: JsonObject = {}) => void registry.callTool(tool, args, "ui");
  const pinIndex = pinned.indexOf(cardId);
  const binned = !!selectInBin(tree, cardId);
  const movePin = (index: number): CardMenuEntry[] => {
    const args = { cardId, index };
    const up = index < pinIndex;
    return [
      {
        kind: "item",
        key: up ? "up" : "down",
        label: up ? strings.moveUp : strings.moveDown,
        icon: up ? "arrow-up" : "arrow-down",
        disabledReason: reason("ui.pins.move", args),
        onSelect: () => call("ui.pins.move", args),
      },
    ];
  };

  const dockItem: CardMenuEntry[] =
    docked === undefined
      ? []
      : docked === cardId
        ? [
            {
              kind: "item",
              key: "dock",
              label: strings.undock,
              icon: "panel-right-close",
              disabledReason: reason("ui.card.undock", { cardId }),
              onSelect: () => call("ui.card.undock", { cardId }),
            },
          ]
        : capabilitiesOf(node).canDock && cardId !== ROOT_ID
          ? [
              {
                kind: "item",
                key: "dock",
                label: strings.dockToSide,
                icon: "panel-right",
                disabledReason: reason("ui.card.dock", { cardId }),
                onSelect: () => call("ui.card.dock", { cardId }),
              },
            ]
          : [];

  const bottomArgs = { position: "bottom" } as const;
  const bottomItem: CardMenuEntry[] =
    bottomDocked === undefined
      ? []
      : bottomDocked === cardId
        ? [
            {
              kind: "item",
              key: "dockBottom",
              label: strings.undock,
              icon: "panel-bottom-close",
              disabledReason: reason("ui.card.undock", { cardId, ...bottomArgs }),
              onSelect: () => call("ui.card.undock", { cardId, ...bottomArgs }),
            },
          ]
        : capabilitiesOf(node).canDock && cardId !== ROOT_ID
          ? [
              {
                kind: "item",
                key: "dockBottom",
                label: strings.dockToBottom,
                icon: "panel-bottom",
                disabledReason: reason("ui.card.dock", { cardId, ...bottomArgs }),
                onSelect: () => call("ui.card.dock", { cardId, ...bottomArgs }),
              },
            ]
          : [];

  const all: CardMenuEntry[] = [
    ...(cardId === focusId
      ? []
      : [
          {
            kind: "item",
            key: "open",
            label: docked === cardId || bottomDocked === cardId ? strings.showInDock : strings.open,
            icon: "maximize-2",
            disabledReason: openRefusal(node, reason),
            onSelect: () => actions.open(cardId),
          } satisfies CardMenuEntry,
          { kind: "separator", key: "s1" } satisfies CardMenuEntry,
        ]),
    {
      kind: "item",
      key: "rename",
      label: strings.rename,
      icon: "pencil",
      disabledReason: reason("ui.card.beginRename", { cardId }),
      onSelect: () => actions.beginRename(cardId),
    },
    pinIndex === -1
      ? {
          kind: "item",
          key: "pin",
          label: strings.pinToPanel,
          icon: "pin",
          disabledReason: reason("ui.pins.add", { cardId }),
          onSelect: () => call("ui.pins.add", { cardId }),
        }
      : {
          kind: "item",
          key: "pin",
          label: strings.unpinFromPanel,
          icon: "pin-off",
          disabledReason: reason("ui.pins.remove", { cardId }),
          onSelect: () => call("ui.pins.remove", { cardId }),
        },
    ...(pinnedRow && pinIndex !== -1 ? [...movePin(pinIndex - 1), ...movePin(pinIndex + 1)] : []),
    ...dockItem,
    ...bottomItem,
    ...sizeItem(input, binned, reason, call),
    { kind: "separator", key: "s2" },
    input.shareOpens
      ? {
          kind: "item",
          key: "link",
          label: strings.shareMenu,
          icon: "share-2",
          disabledReason: reason("ui.share.open", { cardId }),
          onSelect: () => actions.openShare(cardId),
        }
      : {
          kind: "item",
          key: "link",
          label: strings.copyLink,
          icon: "link",
          disabledReason: reason("workspace.share.copyLink", { cardId }),
          onSelect: () => actions.share(cardId),
        },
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
      (item): CardMenuEntry => ({
        kind: "item",
        key: `watch-${item.key}`,
        label: item.label,
        icon: item.key === "subtree" ? "list-tree" : item.args["watching"] ? "eye" : "eye-off",
        role: item.role,
        ...(item.checked === undefined ? {} : { checked: item.checked }),
        disabledReason: reason(WATCH_TOOL, item.args),
        onSelect: () => call(WATCH_TOOL, item.args),
      }),
    ),
    { kind: "separator", key: "s3" },
    {
      kind: "item",
      key: "move",
      label: strings.moveTo,
      icon: "move",
      disabledReason: reason("ui.movePicker.open", { cardId }),
      onSelect: () => actions.openPicker({ mode: "move", cardId }),
    },
    {
      kind: "item",
      key: "duplicate",
      label: strings.duplicate,
      icon: "copy",
      modKey: "D",
      disabledReason: reason("workspace.card.copy", { cardId }),
      onSelect: () => actions.duplicate(cardId),
    },
    ...(selectArchiveOwner(tree, cardId)
      ? [
          {
            kind: "item",
            key: "archive",
            label: strings.archive,
            icon: "archive",
            disabledReason: reason("workspace.card.archive", { cardId }),
            onSelect: () => call("workspace.card.archive", { cardId }),
          } satisfies CardMenuEntry,
        ]
      : []),
    { kind: "separator", key: "s6" },
    ...menuEntries(registry, strings, tree, node, selectSummary(tree, cardId)).map(
      (entry): CardMenuEntry => ({
        kind: "item",
        key: `type-${entry.key}`,
        label: entry.label,
        icon: "zap",
        iconRef: entry.icon,
        disabledReason: entry.disabledReason,
        onSelect: () => call(entry.tool, entry.args),
      }),
    ),
    { kind: "separator", key: "s5" },
    {
      kind: "item",
      key: "history",
      label: strings.history,
      icon: "history",
      disabledReason: reason("workspace.card.history", { cardId }),
      onSelect: () => actions.openHistory(cardId),
    },
    {
      kind: "item",
      key: "settings",
      label: strings.settings,
      icon: "settings",
      disabledReason: reason("ui.settings.open", { cardId }),
      onSelect: () => actions.openSettings(cardId),
    },
    { kind: "separator", key: "s4" },
    ...(binned
      ? [
          {
            kind: "item",
            key: "restore",
            label: strings.restore,
            icon: "undo-2",
            disabledReason: reason("workspace.card.restore", { cardId }),
            onSelect: () => call("workspace.card.restore", { cardId }),
          } satisfies CardMenuEntry,
        ]
      : []),
    {
      kind: "item",
      key: "delete",
      label: binned ? strings.deletePermanently : strings.deleteCard,
      icon: "trash-2",
      disabledReason: reason(deleteToolFor(tree, cardId), { cardId }),
      onSelect: () => actions.requestDelete(cardId),
    },
  ];

  const codeOf = (tool: string): RefusalCode | undefined => {
    const allowed = registry.checkCall(tool, { cardId }, "ui");
    return allowed === true ? undefined : allowed.code;
  };
  const codes: Readonly<Record<string, RefusalCode | undefined>> = {
    move: codeOf("ui.movePicker.open"),
    duplicate: codeOf("workspace.card.copy"),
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
