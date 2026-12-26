/**
 * Persisted workspace shape (spec 01-model §1). Plain types only: no framework, no DOM (spec
 * 09-architecture §1). Stored in exactly this shape; 0.x has no migrations.
 */
import type { Caller } from "./commandTypes";
import type { JsonObject, JsonValue } from "./jsonSchema";
import type { TileOverride } from "./tiles";

/** `crypto.randomUUID()`; the root is the literal "root". */
export type CardId = string;

export const ROOT_ID: CardId = "root";

/**
 * A reference to another card of the same workspace (spec 01-model §1.1, §7, decision 151): an
 * object whose only key is `ref`. Plain JSON in `data` and facts; reads resolve it (core/refs.ts).
 */
export interface CardRef {
  readonly ref: CardId;
}

/**
 * A function reference (spec 02-card-types §2.5, decision 160): an object whose keys are exactly
 * `fn` and `args`, evaluated where the value is read (core/functions.ts); stored as plain JSON.
 */
export interface FnRef {
  readonly fn: string;
  readonly args: JsonValue;
}

/**
 * Who changed a card and when (spec 01-model §3, decision 150): the tool puts one on every mutating
 * action, from its clock and session; the reducer copies it into the card's meta and reads no
 * clock. `by` is the session's principal, `"local"` on a mount without identity.
 */
export interface Stamp {
  readonly at: string;
  readonly by: string;
}

/** The principal of a mount without identity (spec 01-model §1.2). */
export const LOCAL_PRINCIPAL = "local";

/**
 * The stamp of a card that carries none: the fresh root, and a stored, imported or pulled card
 * written without meta (a hand-written seed or fixture).
 */
export const UNSTAMPED: Stamp = { at: "1970-01-01T00:00:00.000Z", by: LOCAL_PRINCIPAL };

/** A card's meta stamps (spec 01-model §1.2, decision 150). */
export interface CardStamps {
  readonly createdAt: string;
  readonly createdBy: string;
  readonly updatedAt: string;
  readonly updatedBy: string;
}

/** The stamps of a card `stamp` creates. */
export function createdStamps(stamp: Stamp): CardStamps {
  return { createdAt: stamp.at, createdBy: stamp.by, updatedAt: stamp.at, updatedBy: stamp.by };
}

/** `node` updated by `stamp`: its `updatedAt` / `updatedBy` set, the rest kept. */
export function touched<N extends CardStamps>(node: N, stamp: Stamp): N {
  return node.updatedAt === stamp.at && node.updatedBy === stamp.by
    ? node
    : { ...node, updatedAt: stamp.at, updatedBy: stamp.by };
}

/** A workspace identifier (slug or UUID, spec 00-overview §5, 06-persistence-sync §5.2). */
export type WorkspaceId = string;

/**
 * A fresh id: a version 4 UUID from `crypto.getRandomValues`, which (unlike `crypto.randomUUID`)
 * also exists outside secure contexts (a plain-http origin).
 */
export function newId(): CardId {
  const hex = [...crypto.getRandomValues(new Uint8Array(16))].map((byte, i) => {
    const value = i === 6 ? (byte & 0x0f) | 0x40 : i === 8 ? (byte & 0x3f) | 0x80 : byte;
    return value.toString(16).padStart(2, "0");
  });
  const part = (from: number, to: number) => hex.slice(from, to).join("");
  return `${part(0, 4)}-${part(4, 6)}-${part(6, 8)}-${part(8, 10)}-${part(10, 16)}`;
}

export interface CardCapabilities {
  canRename: boolean;
  canDelete: boolean;
  /** Governs Open / Zoom out for this card. */
  canResize: boolean;
  /** Any change of place, reorder or leave; the flags below narrow it (spec 01-model §3). */
  canMove: boolean;
  /** Governs Dock to side (spec 05-shell §1.4); off undocks the card. */
  canDock: boolean;
  /** May leave its parent (needs `canMove` too). */
  canMoveOut: boolean;
  /** May be copied; checked on every card of a copied subtree. */
  canCopy: boolean;
  /** Takes new arrivals: create, move in, copy in, restore into. */
  canAddChildren: boolean;
  /** Parent side: no child reorders or leaves while off. */
  canMoveChildren: boolean;
  /** Parent side: children may reorder, not leave, while off. */
  canMoveChildrenOut: boolean;
}

export const DEFAULT_CAPABILITIES: Readonly<CardCapabilities> = {
  canRename: true,
  canDelete: true,
  canResize: true,
  canMove: true,
  canDock: true,
  canMoveOut: true,
  canCopy: true,
  canAddChildren: true,
  canMoveChildren: true,
  canMoveChildrenOut: true,
};

/**
 * Every capability key (spec 01-model §1): what load, import and a type's `defaultCapabilities`
 * accept.
 */
export const CAPABILITY_KEYS = Object.keys(DEFAULT_CAPABILITIES) as (keyof CardCapabilities)[];

/**
 * The type a card gets when none is named (spec 01-model §1, 05-shell §4.2): Plus's default child
 * type.
 */
export const DEFAULT_CARD_TYPE = "container";

/**
 * The link card type (spec 04-facts-query §6): core keeps its target live (title, home path,
 * inbound links) for cards of this type whose data is `{ target: CardRef }`, whoever registered it.
 */
export const LINK_TYPE = "link";

/**
 * The trash card type (spec 02-card-types §4, 01-model §4): at most one per workspace, the root's
 * bin; its direct children are its items, each with `binned.bin = "trash"`. Core keeps these
 * rules for a card of this type, whoever registered it.
 */
export const TRASH_TYPE = "trash";

/**
 * The templates card type (spec 02-card-types §4): at most one per workspace, under the root; its
 * direct children are templates. Search skips its subtree, as it skips the trash's.
 */
export const TEMPLATES_TYPE = "templates";

/**
 * The assistant card type (spec 08-assistant §1): the built-in leaf the shells' `ui.assistant.open`
 * docks; the card's data is its conversation.
 */
export const ASSISTANT_TYPE = "assistant";

/**
 * The activity card type (spec 02-card-types §4, decision 187): the workspace's list of recent
 * changes. Its views get the shell's activity feed (`ctx.activity`, spec 03-views §1); core gives
 * it to a card of this type, whoever registered it.
 */
export const ACTIVITY_TYPE = "activity";

/**
 * The keyboard shortcuts card type (spec 02-card-types §4, decision 204): the shortcut list and the
 * device's single-key switch. Its full view gets `ctx.singleKeys` (spec 03-views §1); core gives
 * it to a card of this type, whoever registered it.
 */
export const SHORTCUTS_TYPE = "shortcuts";

/**
 * The dock card type (spec 02-card-types §4, decisions 245, 246): system card type per dock slot
 * (`DOCK_SIDE_ID`, `DOCK_BOTTOM_ID`), layout fixed to `tabs`. Its children are link cards to docked
 * cards. Search, trees and export skip it.
 */
export const DOCK_TYPE = "dock";

/**
 * The side and bottom dock cards' ids (decision 246): fixed UUIDs, so a synced tree holding them
 * passes the contract's `CardId` pattern (`root` or a UUID).
 */
export const DOCK_SIDE_ID = "00000000-0000-4000-8000-00000000d0c1";
export const DOCK_BOTTOM_ID = "00000000-0000-4000-8000-00000000d0c2";

/**
 * The debug card type (spec 02-card-types §4, decision 216): a system card with this device's
 * debug-mode switches. Its full view gets `ctx.debug` (spec 03-views §1); core gives it to a card
 * of this type, whoever registered it.
 */
export const DEBUG_TYPE = "debug";

/**
 * The tool approvals card type (spec 02-card-types §4, decision 265): lists pre-approved
 * `<CallerKind>:<tool>` entries and revokes session and persistent approvals. Its full view gets
 * `ctx.approvals` (spec 03-views §1); core gives it to a card of this type, whoever registered it.
 */
export const APPROVALS_TYPE = "approvals";

/** The debug modes a device can turn on (decision 216): `grid` draws the tile grid overlay. */
export const DEBUG_MODES = ["grid", "spacing"] as const;

/** A debug mode (`DEBUG_MODES`). */
export type DebugMode = (typeof DEBUG_MODES)[number];

/** Whether `value` names a debug mode. */
export const isDebugMode = (value: unknown): value is DebugMode =>
  (DEBUG_MODES as readonly unknown[]).includes(value);

/** A bin (spec 01-model §4, decision 159): the root's trash, or an archive owner's archive. */
export type BinKind = "trash" | "archive";

/**
 * Where a bin item came from and when it entered the bin (spec 01-model §4): set on the bin item
 * only, never on the cards inside it.
 */
export interface BinnedInfo {
  readonly bin: BinKind;
  /** The former parent; it need not exist any more. */
  readonly from: CardId;
  /** Its index among the former parent's live children. */
  readonly index: number;
  /** ISO time. */
  readonly at: string;
}

/**
 * No `state`: size derives from depth relative to ui.focusId (spec 02-card-types §1). The meta
 * stamps (decision 150): `created*` set by `addChild` and `copy`, `updated*` by every action that
 * changes the card's own record (title, data, capabilities, place, `binned`).
 */
export interface CardNode extends CardStamps {
  readonly id: CardId;
  readonly title: string;
  /** True until the user renames the card; enables auto-naming (spec 02-card-types §6). */
  readonly autoTitle: boolean;
  /** Card-type registry key (spec 02-card-types §2.1); fixed at creation. */
  readonly type: string;
  /** Owned by the type; checked with its `isValid` when rendered, kept untouched otherwise. */
  readonly data: unknown;
  /** Defaults all true. */
  readonly capabilities: Readonly<Partial<CardCapabilities>>;
  readonly children: readonly CardNode[];
  /**
   * The card's own tile span (decision 214, `tiles.storage: "card"`): the same in every parent;
   * absent = its parent's `childSpans` entry, else its type's. Set by `workspace.card.setTile`;
   * also its shape (decision 257) and its spans per breakpoint (decision 260).
   */
  readonly tile?: TileOverride;
  /**
   * Set only on a bin item (spec 01-model §4): a direct child of the trash card, or an archive
   * owner's child it archived. Binned children follow the live ones in `children`.
   */
  readonly binned?: BinnedInfo;
}

const liveCache = new WeakMap<CardNode, readonly CardNode[]>();

/**
 * `node`'s live children (spec 01-model §2 `selectChildren`): every child but the bin items, so
 * the trash card has none; `node.children` itself when none is binned.
 */
export function liveChildren(node: CardNode): readonly CardNode[] {
  let live = liveCache.get(node);
  if (!live) {
    live = node.children.some((c) => Boolean(c.binned) || c.type === DOCK_TYPE)
      ? node.children.filter((c) => !c.binned && c.type !== DOCK_TYPE)
      : node.children;
    liveCache.set(node, live);
  }
  return live;
}

/** `child`'s index among `parent`'s live children; -1 when it is not one of them. */
export function liveIndexOf(parent: CardNode, child: CardNode): number {
  return liveChildren(parent).indexOf(child);
}

/**
 * Shell layout (spec 05-shell §1.2): `cards` = stage card fills the viewport, navigation panel
 * overlays it.
 */
export type ShellLayout = "cards" | "classic";

/**
 * Developer option of a shell (spec 05-shell §1.2), not persisted. The effective layout is
 * `ui.shellLayout` when `userCanChange` and set, else `default`.
 */
export interface LayoutOptions {
  readonly default: ShellLayout;
  readonly userCanChange: boolean;
}

export const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = { default: "cards", userCanChange: true };

/** A collapsible section of the navigation panel (spec 05-shell §2.3). */
export type PanelSection = "pinned" | "recent" | "cards";

export const PANEL_SECTIONS: readonly PanelSection[] = ["pinned", "recent", "cards"];

/** Light or dark (spec 05-shell §6.3); `dark` is the class on `<html>` that selects dark. */
export type ThemeMode = "dark" | "light";

/**
 * The chosen theme (spec 05-shell §6.3, `ui.theme`): a fixed mode, or `system`, which follows the
 * device's `prefers-color-scheme` (`selectThemeMode` resolves it).
 */
export type ThemePreference = ThemeMode | "system";

/** Most recent cards kept in `ui.recent` (spec 05-shell §2.9). */
export const MAX_RECENT = 10;

/** The dock's width in px (spec 05-shell §1.4, DS §2.3): first shown, narrowest, widest. */
export const DOCK_WIDTH = { initial: 360, min: 280, max: 640 } as const;

/** `width` rounded and held within `DOCK_WIDTH`'s `min` and `max`. */
export function clampDockWidth(width: number): number {
  return Math.min(DOCK_WIDTH.max, Math.max(DOCK_WIDTH.min, Math.round(width)));
}

/**
 * The dock's two slots (spec 05-shell §1.4, decision 239): `side`, beside the stage, in every
 * shell with a dock, and `bottom`, a row under the navigation panel and the stage, where the
 * developer turns it on. Each holds its own card; a card is in one slot at most.
 */
export type DockPosition = "side" | "bottom";

/**
 * The bottom dock's height in px (spec 05-shell §1.4, decision 239): first shown, lowest, tallest.
 */
export const DOCK_HEIGHT = { initial: 280, min: 200, max: 480 } as const;

/** `height` rounded and held within `DOCK_HEIGHT`'s `min` and `max`. */
export function clampDockHeight(height: number): number {
  return Math.min(DOCK_HEIGHT.max, Math.max(DOCK_HEIGHT.min, Math.round(height)));
}

/**
 * The navigation panel's width in px (spec 05-shell §2.3, decision 206): first shown, narrowest,
 * widest.
 */
export const PANEL_WIDTH = { initial: 288, min: 240, max: 480 } as const;

/** `width` rounded and held within `PANEL_WIDTH`'s `min` and `max`. */
export function clampPanelWidth(width: number): number {
  return Math.min(PANEL_WIDTH.max, Math.max(PANEL_WIDTH.min, Math.round(width)));
}

export interface UiState {
  /** The global pointer; the current path is derived from it. */
  readonly focusId: CardId;
  /** Navigation panel open (spec 05-shell §2.3); unset = layout default. */
  readonly panelVisible?: boolean;
  /**
   * The navigation panel's width in px on this device (spec 05-shell §2.3, decision 206), within
   * `PANEL_WIDTH`'s `min` and `max`; unset = `PANEL_WIDTH.initial`.
   */
  readonly panelWidth?: number;
  /** Unset until the user picks one = the developer's default. */
  readonly shellLayout?: ShellLayout;
  /** Cards tree rows expanded (plus ancestors of focus). */
  readonly expandedRows: readonly CardId[];
  /** Most recent first, ≤ MAX_RECENT, never the focus (spec 05-shell §2.9). */
  readonly recent: readonly CardId[];
  /** The user's order (spec 05-shell §2.3). */
  readonly pinned: readonly CardId[];
  /** Unset = every section expanded. */
  readonly collapsedSections?: readonly PanelSection[];
  /**
   * The card docked beside the stage (spec 05-shell §1.4): its full view in the side slot; never
   * the focused card, never root, never one with `canDock` off or in a bin; unset = none.
   */
  readonly dockedCardId?: CardId;
  /**
   * The card docked in the bottom slot (spec 05-shell §1.4, decision 239), under the same rules as
   * `dockedCardId` and never the same card; unset = none.
   */
  readonly bottomDockedCardId?: CardId;
  /**
   * The dock's width in px on this device (spec 05-shell §1.4), within `DOCK_WIDTH`'s `min` and
   * `max`; unset = `DOCK_WIDTH.initial`.
   */
  readonly dockWidth?: number;
  /**
   * The bottom dock's height in px on this device (spec 05-shell §1.4, decision 239), within
   * `DOCK_HEIGHT`'s `min` and `max`; unset = `DOCK_HEIGHT.initial`.
   */
  readonly dockHeight?: number;
  /** Cards whose recommended-actions strip the user dismissed (DS §3.9); unset = none. */
  readonly dismissedActions?: readonly CardId[];
  /**
   * The multi-selection (spec 03-views §3.3, decision 157): live siblings of one parent, in the
   * order chosen; bulk actions take it as `cardIds`. Cleared when the focus moves; not read on
   * load (not persisted). Unset = none.
   */
  readonly selection?: readonly CardId[];
  /** Applied to `<html>` before first paint and on every change (spec 05-shell §6.3). */
  readonly theme: ThemePreference;
  /**
   * Single-character shortcuts (`?`, spec 05-shell §6.2, WCAG 2.1.4) on this device; unset = on,
   * `false` = turned off (`ui.singleKeys.set`).
   */
  readonly singleKeys?: false;
  /**
   * The debug modes turned on on this device (decision 216, `ui.debug.set`), in `DEBUG_MODES`
   * order; unset = none.
   */
  readonly debugModes?: readonly DebugMode[];
  /**
   * Pre-approved `<CallerKind>:<tool>` keys on this device (`ui.toolApprovals.set`, decision 265);
   * unset = none. Kept on import, never exported.
   */
  readonly toolApprovals?: readonly string[];
  /**
   * The bin item to highlight while its bin (the trash, an archive owner) is focused: set when a
   * focus on a binned card was redirected to its bin (spec 01-model §3), cleared by the next focus.
   * Not read on load.
   */
  readonly binItem?: CardId;
}

/**
 * One card without its children (spec 01-model §3 `applyRecords`, spec 07-commands §7): what the
 * audit log records before and after a change, and what undo writes back.
 */
export interface CardSnapshot extends CardStamps {
  readonly id: CardId;
  /** Null only for the root. */
  readonly parentId: CardId | null;
  /** Position among the parent's children. */
  readonly index: number;
  readonly title: string;
  readonly autoTitle: boolean;
  readonly type: string;
  readonly data: unknown;
  readonly capabilities: Readonly<Partial<CardCapabilities>>;
  readonly tile?: TileOverride;
  readonly binned?: BinnedInfo;
}

/**
 * A card the last merge left in conflict (spec 06-persistence-sync §7): the server's value was
 * applied.
 */
export interface SyncConflict {
  readonly id: CardId;
  readonly title: string;
  /** Field names: `title`, `autoTitle`, `data`, `capabilities`, `tile`, `binned`, `place`. */
  readonly fields: readonly string[];
}

/**
 * Save and sync status (spec 06-persistence-sync §1.1): store state, not persisted, never exported.
 * The local adapter reports only `saved` and `error`. `message`: the Problem title for `error`
 * (absent = the shell's save-failure wording); `loginUrl`: where to sign in after a 401 (spec
 * 06-persistence-sync §8).
 */
export interface SyncStatus {
  readonly state: "saved" | "syncing" | "offline" | "conflict" | "error";
  /** Mutations, or the unsaved workspace (whole-workspace mode), waiting for the backend. */
  readonly pending: number;
  readonly conflicts: readonly SyncConflict[];
  /** ISO. */
  readonly lastSyncedAt?: string;
  readonly message?: string;
  readonly loginUrl?: string;
  /**
   * The device cache's last write failed (spec 06-persistence-sync §1.1, decision 268): edits not
   * yet synced may not survive a reload. Cleared by the next write that succeeds.
   */
  readonly cacheFailed?: boolean;
  /**
   * Local edits a server delete overrode (spec 06-persistence-sync §7, "dropped with a notice"):
   * only in the one status reported right after the merge that dropped them.
   */
  readonly dropped?: readonly { readonly id: CardId; readonly title: string }[];
  /**
   * Mutations the server refused (spec 06-persistence-sync §7 `rejected`, sync mode): the card, the
   * Problem slug (`move-cycle`, `parent-not-found`, …) and title. Only in the one status reported
   * after the push.
   */
  readonly rejected?: readonly {
    readonly id: CardId;
    readonly title: string;
    readonly code: string;
    readonly message: string;
  }[];
  /**
   * The caller's roles (spec 06-persistence-sync §9.3, §5.2 L4): only with an L4 backend. `roles`
   * holds the effective role (null = none) of the cards the adapter asked about; a card takes the
   * role of its nearest ancestor-or-self listed (`selectRole`).
   */
  readonly access?: { readonly roles: Readonly<Record<CardId, Role | null>> };
  /**
   * The backend no longer serves this workspace to the caller (spec 06-persistence-sync §9.6,
   * decision 314): `deleted` after a 410 `workspace-gone` (the device cache is cleared), `lost`
   * after a 403 `not-member`. The adapter stops for good; the boot drops the workspace.
   */
  readonly gone?: "deleted" | "lost";
}

/**
 * A role on a card and its subtree (spec 06-persistence-sync §5.2 L4): read; read and write; write
 * and share.
 */
export type Role = "viewer" | "editor" | "owner";

export const SAVED_STATUS: SyncStatus = { state: "saved", pending: 0, conflicts: [] };

/** A notice's severity (spec 05-shell §5): error is announced assertively, the rest politely. */
export type NoticeLevel = "info" | "success" | "warning" | "error";

/**
 * A notice (spec 05-shell §5): store state, never persisted or exported. `source` is `server` for a
 * notification a backend delivered, else `local`; `action` is a registry call made
 * as `caller` (default `ui`) when its button is pressed; `at` is ISO.
 */
export interface Notice {
  readonly id: string;
  readonly level: NoticeLevel;
  readonly text: string;
  readonly action?: { readonly label: string; readonly tool: string; readonly args: JsonObject };
  readonly sticky?: boolean;
  readonly source: "local" | "server";
  readonly cardId?: CardId;
  readonly at: string;
  readonly caller?: Caller;
}

/** Notices kept at most; a new one drops the oldest (spec 05-shell §5). */
export const MAX_NOTICES = 3;

export interface WorkspaceState {
  readonly tree: CardNode;
  readonly ui: UiState;
  /** Unset = `SAVED_STATUS`. Set only by the persistence loop (`setSyncStatus`). */
  readonly sync?: SyncStatus;
  /**
   * Store-only, never persisted or exported: the persisted fields last measured over the size
   * warning threshold (spec 05-shell §10, core/persistedSize.ts); unset = not over. Set only by the
   * persistence loop (`setOversize`).
   */
  readonly oversize?: boolean;
  /**
   * Store-only, never persisted or exported: the device's `prefers-color-scheme` as the theme sync
   * last read it (core/browser/theme.ts, `setSystemTheme`), what `ui.theme` `system` resolves to;
   * unset = `dark`.
   */
  readonly systemTheme?: ThemeMode;
  /** Oldest first; unset = none. Changed only by `ui.notify` and `ui.notify.dismiss`. */
  readonly notices?: readonly Notice[];
  /**
   * Store-only, never persisted or exported: the time (ISO) the last summary `wakeAt` passed
   * (spec 04-facts-query §7), set by `workspace.tick`; a change tells subscribers to read the
   * summaries again.
   */
  readonly tick?: string;
}

/**
 * The `ui` fields that are stored (spec 01-model §1.3): all but the multi-selection, which is
 * never written (decision 157). `ui` itself when it holds no selection.
 */
export function persistedUi(ui: UiState): UiState {
  if (ui.selection === undefined) return ui;
  const { selection: _selection, ...rest } = ui;
  return rest;
}

/** Whether `a` and `b` store the same `ui`: every field but the selection is the same value. */
export function samePersistedUi(a: UiState, b: UiState): boolean {
  if (a === b) return true;
  const x = persistedUi(a);
  const y = persistedUi(b);
  const keys = Object.keys(x);
  return (
    keys.length === Object.keys(y).length &&
    keys.every((k) => Reflect.get(x, k) === Reflect.get(y, k))
  );
}

export function capabilitiesOf(node: CardNode): CardCapabilities {
  return { ...DEFAULT_CAPABILITIES, ...node.capabilities };
}
