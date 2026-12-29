/**
 * Persisted workspace shape (spec 01-model §1). Plain types only: no framework, no DOM. Stored in
 * exactly this shape; 0.x has no migrations.
 */
import type { Caller } from "./commandTypes";
import type { JsonObject, JsonValue } from "./jsonSchema";
import type { TileOverride } from "./tiles";

/** A UUID; the root is the literal "root". */
export type CardId = string;

export const ROOT_ID: CardId = "root";

/**
 * A reference to another card of the same workspace: an object whose only key is `ref`. Reads
 * resolve it (core/refs.ts).
 */
export interface CardRef {
  readonly ref: CardId;
}

/**
 * A function reference (spec 02-card-types §2.5): an object whose keys are exactly `fn` and `args`,
 * evaluated where the value is read (core/functions.ts).
 */
export interface FnRef {
  readonly fn: string;
  readonly args: JsonValue;
}

/**
 * Who changed a card and when: the tool puts one on every mutating action, so the reducer reads no
 * clock. `by` is the session's principal, `"local"` on a mount without identity.
 */
export interface Stamp {
  readonly at: string;
  readonly by: string;
}

/** The principal of a mount without identity. */
export const LOCAL_PRINCIPAL = "local";

/** The stamp of a card that carries none: the fresh root, a hand-written seed or fixture. */
export const UNSTAMPED: Stamp = { at: "1970-01-01T00:00:00.000Z", by: LOCAL_PRINCIPAL };

export interface CardStamps {
  readonly createdAt: string;
  readonly createdBy: string;
  readonly updatedAt: string;
  readonly updatedBy: string;
}

export function createdStamps(stamp: Stamp): CardStamps {
  return { createdAt: stamp.at, createdBy: stamp.by, updatedAt: stamp.at, updatedBy: stamp.by };
}

export function touched<N extends CardStamps>(node: N, stamp: Stamp): N {
  return node.updatedAt === stamp.at && node.updatedBy === stamp.by
    ? node
    : { ...node, updatedAt: stamp.at, updatedBy: stamp.by };
}

/** A slug or UUID. */
export type WorkspaceId = string;

/**
 * A version 4 UUID from `crypto.getRandomValues`, which (unlike `crypto.randomUUID`) also exists
 * outside secure contexts (a plain-http origin).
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
  /** Any change of place, reorder or leave; the flags below narrow it. */
  canMove: boolean;
  /** Governs Dock to side; off undocks the card. */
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

export const CAPABILITY_KEYS = Object.keys(DEFAULT_CAPABILITIES) as (keyof CardCapabilities)[];

/** The type a card gets when none is named: Plus's default child type. */
export const DEFAULT_CARD_TYPE = "container";

/**
 * Core keeps the target live (title, home path, inbound links) of a card of this type whose data is
 * `{ target: CardRef }`, whoever registered it (spec 04-facts-query §6).
 */
export const LINK_TYPE = "link";

/**
 * At most one per workspace, the root's bin (spec 01-model §4); its direct children are its items,
 * each with `binned.bin = "trash"`. Core keeps these rules whoever registered the type.
 */
export const TRASH_TYPE = "trash";

/**
 * At most one per workspace, under the root; its direct children are templates. Search skips its
 * subtree, as it skips the trash's.
 */
export const TEMPLATES_TYPE = "templates";

/**
 * The built-in leaf `ui.assistant.open` docks; the card's data is its conversation (spec
 * 08-assistant §1).
 */
export const ASSISTANT_TYPE = "assistant";

/**
 * The workspace's list of recent changes. Core gives its views the shell's activity feed
 * (`ctx.activity`), whoever registered the type.
 */
export const ACTIVITY_TYPE = "activity";

/**
 * The shortcut list and the device's single-key switch. Core gives its full view `ctx.singleKeys`,
 * whoever registered the type.
 */
export const SHORTCUTS_TYPE = "shortcuts";

/**
 * A system card per dock slot (`DOCK_SIDE_ID`, `DOCK_BOTTOM_ID`), layout fixed to `tabs` (spec
 * 02-card-types §4). Its children are link cards to docked cards. Search, trees and export skip it.
 */
export const DOCK_TYPE = "dock";

/**
 * Fixed UUIDs, so a synced tree holding them passes the contract's `CardId` pattern (`root` or a
 * UUID).
 */
export const DOCK_SIDE_ID = "00000000-0000-4000-8000-00000000d0c1";
export const DOCK_BOTTOM_ID = "00000000-0000-4000-8000-00000000d0c2";

/**
 * A system card with this device's debug-mode switches. Core gives its full view `ctx.debug`,
 * whoever registered the type.
 */
export const DEBUG_TYPE = "debug";

/**
 * Lists pre-approved `<CallerKind>:<tool>` entries and revokes session and persistent approvals.
 * Core gives its full view `ctx.approvals`, whoever registered the type.
 */
export const APPROVALS_TYPE = "approvals";

/** The debug modes a device can turn on (decision 216). */
export const DEBUG_MODES = ["grid", "spacing"] as const;

export type DebugMode = (typeof DEBUG_MODES)[number];

export const isDebugMode = (value: unknown): value is DebugMode =>
  (DEBUG_MODES as readonly unknown[]).includes(value);

/** A bin (spec 01-model §4): the root's trash, or an archive owner's archive. */
export type BinKind = "trash" | "archive";

/**
 * Where a bin item came from and when it entered the bin: set on the bin item only, never on the
 * cards inside it.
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
 * No `state`: size derives from depth relative to `ui.focusId`. `created*` is set by `addChild` and
 * `copy`, `updated*` by every action that changes the card's own record (title, data, capabilities,
 * place, `binned`).
 */
export interface CardNode extends CardStamps {
  readonly id: CardId;
  readonly title: string;
  /** True until the user renames the card; enables auto-naming. */
  readonly autoTitle: boolean;
  /** Card-type registry key; fixed at creation. */
  readonly type: string;
  /** Owned by the type; checked with its `isValid` when rendered, kept untouched otherwise. */
  readonly data: unknown;
  /** Defaults all true. */
  readonly capabilities: Readonly<Partial<CardCapabilities>>;
  readonly children: readonly CardNode[];
  /**
   * The card's own tile span, shape and spans per breakpoint (decision 214,
   * `tiles.storage: "card"`), the same in every parent; absent = its parent's `childSpans` entry,
   * else its type's.
   */
  readonly tile?: TileOverride;
  /**
   * Set only on a bin item: a direct child of the trash card, or an archive owner's child it
   * archived. Binned children follow the live ones in `children`.
   */
  readonly binned?: BinnedInfo;
}

const liveCache = new WeakMap<CardNode, readonly CardNode[]>();

/**
 * Every child but the bin items and the dock cards, so the trash card has none; `node.children`
 * itself when nothing is left out.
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

/** -1 when `child` is not a live child of `parent`. */
export function liveIndexOf(parent: CardNode, child: CardNode): number {
  return liveChildren(parent).indexOf(child);
}

/** `cards` = stage card fills the viewport, navigation panel overlays it (spec 05-shell §1.2). */
export type ShellLayout = "cards" | "classic";

/**
 * Developer option of a shell, not persisted. The effective layout is `ui.shellLayout` when
 * `userCanChange` and set, else `default`.
 */
export interface LayoutOptions {
  readonly default: ShellLayout;
  readonly userCanChange: boolean;
}

export const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = { default: "cards", userCanChange: true };

/** A collapsible section of the navigation panel. */
export type PanelSection = "pinned" | "recent" | "cards";

export const PANEL_SECTIONS: readonly PanelSection[] = ["pinned", "recent", "cards"];

/** `dark` is the class on `<html>` that selects dark. */
export type ThemeMode = "dark" | "light";

/** `system` follows the device's `prefers-color-scheme`; `selectThemeMode` resolves it. */
export type ThemePreference = ThemeMode | "system";

/** Most recent cards kept in `ui.recent`. */
export const MAX_RECENT = 10;

/** The dock's width in px (spec 05-shell §1.4): first shown, narrowest, widest. */
export const DOCK_WIDTH = { initial: 360, min: 280, max: 640 } as const;

const clampTo = (range: { readonly min: number; readonly max: number }, value: number): number =>
  Math.min(range.max, Math.max(range.min, Math.round(value)));

export const clampDockWidth = (width: number): number => clampTo(DOCK_WIDTH, width);

/**
 * The dock's two slots (spec 05-shell §1.4): `side`, beside the stage, and `bottom`, a row under
 * the navigation panel and the stage, where the developer turns it on. A card is in one slot at
 * most.
 */
export type DockPosition = "side" | "bottom";

/** The bottom dock's height in px: first shown, lowest, tallest. */
export const DOCK_HEIGHT = { initial: 280, min: 200, max: 480 } as const;

export const clampDockHeight = (height: number): number => clampTo(DOCK_HEIGHT, height);

/** The navigation panel's width in px: first shown, narrowest, widest. */
export const PANEL_WIDTH = { initial: 288, min: 240, max: 480 } as const;

export const clampPanelWidth = (width: number): number => clampTo(PANEL_WIDTH, width);

export interface UiState {
  /** The global pointer; the current path is derived from it. */
  readonly focusId: CardId;
  /** Navigation panel open; unset = layout default. */
  readonly panelVisible?: boolean;
  /** Px on this device, within `PANEL_WIDTH`; unset = its `initial`. */
  readonly panelWidth?: number;
  /** Unset until the user picks one = the developer's default. */
  readonly shellLayout?: ShellLayout;
  /** Cards tree rows expanded (plus ancestors of focus). */
  readonly expandedRows: readonly CardId[];
  /** Most recent first, ≤ MAX_RECENT, never the focus. */
  readonly recent: readonly CardId[];
  /** The user's order. */
  readonly pinned: readonly CardId[];
  /** Unset = every section expanded. */
  readonly collapsedSections?: readonly PanelSection[];
  /**
   * The card shown in the side dock slot: never the focused card, never root, never one with
   * `canDock` off or in a bin; unset = none.
   */
  readonly dockedCardId?: CardId;
  /**
   * The card shown in the bottom slot, under the same rules as `dockedCardId` and never the same
   * card; unset = none.
   */
  readonly bottomDockedCardId?: CardId;
  /** Px on this device, within `DOCK_WIDTH`; unset = its `initial`. */
  readonly dockWidth?: number;
  /** Px on this device, within `DOCK_HEIGHT`; unset = its `initial`. */
  readonly dockHeight?: number;
  /** Cards whose recommended-actions strip the user dismissed; unset = none. */
  readonly dismissedActions?: readonly CardId[];
  /**
   * The multi-selection (spec 03-views §3.3): live siblings of one parent, in the order chosen;
   * bulk actions take it as `cardIds`. Cleared when the focus moves; not persisted. Unset = none.
   */
  readonly selection?: readonly CardId[];
  /** Applied to `<html>` before first paint and on every change. */
  readonly theme: ThemePreference;
  /**
   * Single-character shortcuts (`?`, WCAG 2.1.4) on this device; unset = on, `false` = turned off.
   */
  readonly singleKeys?: false;
  /** On this device, in `DEBUG_MODES` order; unset = none. */
  readonly debugModes?: readonly DebugMode[];
  /**
   * Pre-approved `<CallerKind>:<tool>` keys on this device; unset = none. Kept on import, never
   * exported.
   */
  readonly toolApprovals?: readonly string[];
  /**
   * The bin item to highlight while its bin is focused: set when a focus on a binned card was
   * redirected to its bin, cleared by the next focus. Not read on load.
   */
  readonly binItem?: CardId;
}

/**
 * One card without its children: what the audit log records before and after a change, and what
 * undo writes back.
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

/** A card the last merge left in conflict: the server's value was applied. */
export interface SyncConflict {
  readonly id: CardId;
  readonly title: string;
  /** Field names: `title`, `autoTitle`, `data`, `capabilities`, `tile`, `binned`, `place`. */
  readonly fields: readonly string[];
}

/**
 * Save and sync status (spec 06-persistence-sync §1.1), never persisted or exported. The local
 * adapter reports only `saved` and `error`. `message`: the Problem title for `error` (absent = the
 * shell's save-failure wording); `loginUrl`: where to sign in after a 401.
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
   * The device cache's last write failed: edits not yet synced may not survive a reload. Cleared by
   * the next write that succeeds.
   */
  readonly cacheFailed?: boolean;
  /**
   * Local edits a server delete overrode (spec 06-persistence-sync §7): only in the one status
   * reported right after the merge that dropped them.
   */
  readonly dropped?: readonly { readonly id: CardId; readonly title: string }[];
  /**
   * Mutations the server refused: the card, the Problem slug (`move-cycle`, `parent-not-found`, …)
   * and title. Only in the one status reported after the push.
   */
  readonly rejected?: readonly {
    readonly id: CardId;
    readonly title: string;
    readonly code: string;
    readonly message: string;
  }[];
  /**
   * The caller's roles (spec 06-persistence-sync §9.3): only with an L4 backend. `roles` holds the
   * effective role (null = none) of the cards the adapter asked about; a card takes the role of its
   * nearest listed ancestor-or-self (`selectRole`).
   */
  readonly access?: { readonly roles: Readonly<Record<CardId, Role | null>> };
  /**
   * The backend no longer serves this workspace to the caller (spec 06-persistence-sync §9.6):
   * `deleted` after a 410 `workspace-gone` (the device cache is cleared), `lost` after a 403
   * `not-member`. The adapter stops for good; the boot drops the workspace.
   */
  readonly gone?: "deleted" | "lost";
}

/** A role on a card and its subtree: read; read and write; write and share. */
export type Role = "viewer" | "editor" | "owner";

export const SAVED_STATUS: SyncStatus = { state: "saved", pending: 0, conflicts: [] };

/** Error is announced assertively, the rest politely. */
export type NoticeLevel = "info" | "success" | "warning" | "error";

/**
 * A notice (spec 05-shell §5), never persisted or exported. `source` is `server` for a notification
 * a backend delivered; `action` is a registry call made as `caller` (default `ui`) when its button
 * is pressed; `at` is ISO.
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

/** A new one drops the oldest. */
export const MAX_NOTICES = 3;

export interface WorkspaceState {
  readonly tree: CardNode;
  readonly ui: UiState;
  /** Unset = `SAVED_STATUS`. Set only by the persistence loop. */
  readonly sync?: SyncStatus;
  /**
   * Never persisted or exported: the persisted fields last measured over the size warning threshold
   * (core/persistedSize.ts); unset = not over. Set only by the persistence loop.
   */
  readonly oversize?: boolean;
  /**
   * Never persisted or exported: the device's `prefers-color-scheme` as last read
   * (core/browser/theme.ts), what `ui.theme` `system` resolves to; unset = `dark`.
   */
  readonly systemTheme?: ThemeMode;
  /** Oldest first; unset = none. */
  readonly notices?: readonly Notice[];
  /**
   * Never persisted or exported: the time (ISO) the last summary `wakeAt` passed, set by
   * `workspace.tick`; a change tells subscribers to read the summaries again.
   */
  readonly tick?: string;
}

/** The `ui` fields that are stored: all but the multi-selection. `ui` itself when it holds none. */
export function persistedUi(ui: UiState): UiState {
  if (ui.selection === undefined) return ui;
  const { selection: _selection, ...rest } = ui;
  return rest;
}

/** Whether `a` and `b` store the same `ui`, compared by identity per field. */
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
