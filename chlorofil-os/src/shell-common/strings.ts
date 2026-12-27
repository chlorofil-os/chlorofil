/**
 * Shell options of the reference shell (spec 05-shell §1.2, §4.1, 09-architecture §5): which card
 * mechanics the chrome shows, and its user-visible wording. An app whose end users never think in
 * "cards" replaces both; every option absent = the default chrome and wording.
 */
import {
  type ActorKind,
  type AgentCaller,
  type AppHostWords,
  type CallerKind,
  type CardNode,
  type ChildPreview,
  childTypeOf,
  type DebugMode,
  type ErrorInfo,
  DEFAULT_CARD_TYPE,
  getCardType,
  type LayoutName,
  type LayoutOptions,
  type MetaField,
  type Refusal,
  type RefusalCode,
  refusalOfResult,
  type RefusalParams,
  showsNumber,
  type SyncStatus,
  type TabClose,
  type TileConfig,
  tileConfigOf,
  type TileFit,
  type TileOptions,
  type TilePacking,
  type TOOL_GROUPS,
  type ToolPermissionRow,
  type ToolPermissionState,
  type ToolResult,
} from "@/core";
import type { ShortcutGroup, ShortcutName } from "@/core/browser/keys";
import type { GridNumber, GridSetting } from "./layoutSettings";

/**
 * Key-cap names the shortcut list words (spec 05-shell §6.2): Escape, the modifiers off Apple
 * platforms (macOS and iOS show ⌘ ⌥ ⇧) and the tile's Open keys.
 */
export type KeyName = "escape" | "ctrl" | "alt" | "shift" | "enterSpace";

/**
 * The shell's user-visible wording. `{title}` and `{n}` are filled in where the text names a card
 * or a count. Labels derived from these follow them: the switcher's dialog name and the Jump
 * buttons are `jumpPlaceholder` without its trailing ellipsis.
 */
export interface ShellStrings {
  /** Plus when the default child type is `container` (spec 05-shell §4.2); else "Add <label>". */
  readonly addCard: string;
  readonly cardActions: string;
  readonly cardToolbar: string;
  readonly jumpPlaceholder: string;
  readonly searchHint: string;
  /**
   * The quick switcher's command side (spec 05-shell §7): no command matches, the Commands and
   * In content groups, the current card's badge, a command form's Back and Run, a failed run's
   * fallback text, and a field's messages (`{label}` the field, `{problem}` the schema's).
   */
  readonly noCommandsMatch: string;
  readonly commandsSection: string;
  readonly contentSection: string;
  readonly switcherCurrent: string;
  /**
   * A card row's accessible name (spec 05-shell §2.7): `{title}` in its parent `{path}`, and the
   * current card's; the rows' live count (`{n}` ≠ 1; one).
   */
  readonly switcherIn: string;
  readonly switcherCurrentName: string;
  readonly resultCount: string;
  readonly resultCountOne: string;
  readonly commandBack: string;
  readonly commandRun: string;
  readonly commandFailed: string;
  readonly fieldChoose: string;
  readonly fieldMissing: string;
  readonly fieldNotNumber: string;
  readonly fieldProblem: string;
  readonly noTitleMatches: string;
  /** Panel section, its tree, the switcher's list and its title-match group. */
  readonly cardsSection: string;
  readonly cardsIn: string;
  readonly cardPath: string;
  readonly deleteTitle: string;
  /** With `{n}` > 1 inside; `deleteBodyOne` with one; `deleteBodyLeaf` with none. */
  readonly deleteBody: string;
  readonly deleteBodyOne: string;
  readonly deleteBodyLeaf: string;
  readonly titleLabel: string;
  readonly renderFailed: string;
  readonly reload: string;
  readonly notFound: string;
  readonly copyId: string;
  readonly idCopied: string;
  readonly linkLabel: string;
  readonly linkNote: string;
  /**
   * The container's empty state (DS §3.8): the root's at full size (`workspaceEmpty`), any other
   * container's (`containerEmpty`).
   */
  /**
   * Card type names in the app's words, by type name (`{ note: "Memo", trash: "Bin" }`): every
   * place the shell shows a type's label (Plus, the type pickers, badges, Settings, a new card's
   * suggested title) reads `typeLabel`; a type left out keeps its definition's `label`.
   */
  readonly typeNames: Readonly<Partial<Record<string, string>>>;
  readonly workspaceEmpty: string;
  readonly containerEmpty: string;
  /**
   * The Settings dialog's fixed rows (spec 05-shell §4.4): UUID, Type (`settingsUnknownType` for a
   * type not registered, `{type}`), Number (`settingsRootNumber` for the root), Home path and the
   * child count's value (`{direct}`, `{all}`).
   */
  readonly settingsUuid: string;
  readonly settingsType: string;
  readonly settingsUnknownType: string;
  readonly settingsNumber: string;
  readonly settingsRootNumber: string;
  readonly settingsHomePath: string;
  readonly settingsChildCount: string;
  readonly settingsChildren: string;
  readonly settingsLinks: string;
  /** The Unknown type fallback (spec 02-card-types §2.1): `{type}` is the unregistered type. */
  readonly unknownTypeTitle: string;
  readonly unknownTypeBody: string;
  /** The Invalid data fallback: `{type}` is the type's label. */
  readonly invalidDataTitle: string;
  readonly invalidDataBody: string;
  readonly resetDataTitle: string;
  readonly dismissSuggestions: string;
  /** Layout names: workspace menu and palette ("Layout: Cards"). */
  readonly layoutCards: string;
  readonly layoutClassic: string;
  /**
   * The card menu (spec 05-shell §3): its name (`{title}` the card) and items; "Open" is `open`,
   * the dock items are `dockToSide` / `undock` / `showInDock`, "Share…" at L4 is `shareMenu`.
   */
  readonly cardMenuOf: string;
  readonly rename: string;
  readonly pinToPanel: string;
  readonly unpinFromPanel: string;
  /**
   * The card menu's Size submenu (decision 214, spec 05-shell §3.1): its item, the submenu's name
   * (`{title}` the card), each preset's span line (`{cols}`, `{rows}`) and the reset item; the
   * preset labels are the mount option `tiles.presets`.
   */
  readonly tileSize: string;
  readonly tileSizeOf: string;
  readonly tileSpanLine: string;
  readonly tileSizeReset: string;
  /**
   * The Size item's second line with `tiles.breakpoints` (decision 260): the edit lands on the
   * grid's width only.
   */
  readonly tileSizeForWidth: string;
  /** The Size submenu's shape items (decision 257). */
  readonly tileShapeRect: string;
  readonly tileShapeCircle: string;
  readonly tileShapePill: string;
  readonly tileShapeHexagon: string;
  readonly moveUp: string;
  readonly moveDown: string;
  readonly copyLink: string;
  readonly moveTo: string;
  readonly duplicate: string;
  readonly settings: string;
  readonly deleteCard: string;
  /** Archive (spec 05-shell §4.7, decision 159): the card menu, palette and bulk item. */
  readonly archive: string;
  /** History (spec 07-commands §7.3, decision 162): the card menu item. */
  readonly history: string;
  /**
   * A container's empty-state actions (DS §3.9) beside `addCard` and `linkExisting`: add a note,
   * and on the root import a workspace.
   */
  readonly addNote: string;
  readonly importWorkspace: string;
  /**
   * The card picker (spec 05-shell §4.5, 04-facts-query §6): titles per mode (`{title}`: the card
   * moved or copied).
   */
  readonly moveTitle: string;
  readonly copyTitle: string;
  readonly linkPickerTitle: string;
  /** The Move / Copy toggle and its two options. */
  readonly pickerMode: string;
  readonly pickerMove: string;
  readonly pickerCopy: string;
  /** The picker's list of cards; a row's "<title> in <parent>" connector; its filter field. */
  readonly pickerList: string;
  readonly pickerRowIn: string;
  readonly pickerFilter: string;
  /** Plus's entry for the link type, which opens the picker (spec 04-facts-query §6). */
  readonly linkExisting: string;
  readonly cancel: string;
  /**
   * `ctx.confirm` and `ctx.pick` (spec 03-views §1.7): the default confirm label and the picker's
   * default name.
   */
  readonly confirm: string;
  readonly pickLabel: string;
  /**
   * The page-hold indicator (spec 05-shell §1.5): the newest hold's `{reason}` and `{n}` more
   * holds.
   */
  readonly pageHeldMore: string;
  readonly close: string;
  /** Link card views (spec 04-facts-query §6). */
  readonly linkBadge: string;
  readonly linkBroken: string;
  readonly linkBrokenBody: string;
  /** A link whose target the user holds no grant on (`noAccess`, spec 04-facts-query §6). */
  readonly linkNoAccess: string;
  readonly openTarget: string;
  /**
   * Query view cards (spec 02-card-types §4, 04-facts-query §3): where they read (`{title}`), the
   * match count (`{n}` > 1; one; none), the cut list's rest (`{n}`), and the filter editor: types,
   * filters, the add-filter fields (field kind, fact, comparison, value) and button, a filter's
   * remove button (`{filter}`).
   */
  readonly queryIn: string;
  readonly queryMatches: string;
  readonly queryMatchesOne: string;
  readonly queryNone: string;
  readonly queryMore: string;
  readonly queryTypes: string;
  readonly queryAnyType: string;
  readonly queryFilters: string;
  readonly queryField: string;
  readonly queryFact: string;
  readonly queryOp: string;
  readonly queryValue: string;
  readonly queryAddFilter: string;
  readonly queryRemoveFilter: string;
  /**
   * The saved view's editor (spec 04-facts-query §5, decision 155): sort (a field and its
   * direction, or outline order), group (a field, or none), layout and table columns (add, remove
   * `{column}`).
   */
  readonly querySort: string;
  readonly querySortNone: string;
  readonly querySortAsc: string;
  readonly querySortDesc: string;
  readonly queryGroup: string;
  readonly queryGroupNone: string;
  readonly queryColumns: string;
  readonly queryAddColumn: string;
  readonly queryRemoveColumn: string;
  /**
   * Layouts (spec 03-views §3, decision 154): the layout picker and each layout's name, the lane of
   * items without a lane value, the board, calendar and timeline fields (`{field}` names one), the
   * calendar's month buttons, items without a date (`{n}`), the title column, a cell editor's name
   * (`{column}` of `{title}`) and the empty layout.
   */
  readonly layoutLabel: string;
  readonly layoutNames: Readonly<Record<LayoutName, string>>;
  readonly layoutNone: string;
  readonly layoutBy: string;
  readonly layoutDate: string;
  readonly layoutStart: string;
  readonly layoutEnd: string;
  readonly layoutDropAction: string;
  readonly layoutPrevMonth: string;
  readonly layoutNextMonth: string;
  readonly layoutUndated: string;
  readonly layoutTitleColumn: string;
  readonly layoutEditCell: string;
  readonly layoutEmpty: string;
  readonly closeTab: string;
  readonly tabsMore: string;
  /**
   * The layout picker's structured controls (decision 202): the source groups, the meta fields'
   * names, "Custom…" and its text input (`{setting}`), the drop action's empty choice, and the
   * column and lane list editors (`{name}` a column or lane, `{n}` a lane's position) with their
   * reset buttons and the refusal of a lane named twice.
   */
  readonly layoutSourceGroups: Readonly<Record<"fact" | "meta" | "field", string>>;
  readonly layoutMetaNames: Readonly<Record<MetaField, string>>;
  readonly layoutCustom: string;
  readonly layoutCustomOf: string;
  readonly layoutNoDropAction: string;
  /**
   * The grid settings of the layout picker (decisions 212, 217): their labels, the "Default"
   * choice (the mount option `tiles` applies) and each value's name.
   */
  readonly layoutGridSettings: Readonly<Record<GridSetting, string>>;
  readonly layoutGridDefault: string;
  /** The `tabs` layout's close setting (decision 261): its label and each value's name. */
  readonly layoutTabsClose: string;
  readonly layoutTabsCloseValues: Readonly<Record<TabClose, string>>;
  /** The `tabs` layout's new card button setting (decision 263): its label and the two choices. */
  readonly layoutTabsNewTab: string;
  readonly layoutTabsNewTabValues: { readonly shown: string; readonly hidden: string };
  readonly layoutGridValues: {
    readonly fit: Readonly<Record<TileFit, string>>;
    readonly packing: Readonly<Record<TilePacking, string>>;
    readonly spans: Readonly<Record<"on" | "off", string>>;
  };
  /**
   * The grid's number fields (decision 212): their labels, and the problem shown for a value the
   * grid options refuse (`{min}`, `{max}`).
   */
  readonly layoutGridNumbers: Readonly<Record<GridNumber, string>>;
  readonly layoutGridNumberProblem: string;
  readonly layoutGridNumberRange: string;
  readonly layoutColumns: string;
  readonly layoutColumnAdd: string;
  readonly layoutColumnRemove: string;
  readonly layoutColumnsReset: string;
  readonly layoutLanes: string;
  readonly layoutLaneOf: string;
  readonly layoutLaneNew: string;
  readonly layoutLaneAdd: string;
  readonly layoutLaneRemove: string;
  readonly layoutLanesReset: string;
  readonly layoutLaneTaken: string;
  readonly layoutMoveUp: string;
  readonly layoutMoveDown: string;
  /**
   * Selection and bulk actions (spec 03-views §3.3, 05-shell §4.10, decision 157): the count
   * (`{n}`), the bulk bar's and bulk menu's names, Clear, the bulk picker titles (`{n}` cards), and
   * the live region after a bulk trash or move (`{n}`, `{parent}`).
   */
  readonly selectedCount: string;
  readonly bulkActions: string;
  readonly bulkMenuOf: string;
  readonly clearSelection: string;
  readonly moveManyTitle: string;
  readonly copyManyTitle: string;
  readonly trashedMany: string;
  readonly movedMany: string;
  /** Runtime fields (spec 03-views §3.4, decision 166): the form's heading and its Save button. */
  readonly fieldsHeading: string;
  readonly fieldsSave: string;
  /** Live region (spec 05-shell §6.1): `{title}` moved into `{parent}`; `{n}` cards copied. */
  readonly moved: string;
  readonly copied: string;
  readonly copiedOne: string;
  /** Delete dialog (spec 05-shell §4.6): `{n}` > 1 link cards left pointing to nothing; one. */
  readonly deleteLinks: string;
  readonly deleteLinksOne: string;
  /**
   * Export and import (spec 06-persistence-sync §3): workspace menu group and items, classic
   * top-bar buttons.
   */
  readonly dataGroup: string;
  readonly exportLabel: string;
  readonly importLabel: string;
  /** The classic top-bar Import button and its tooltip. */
  readonly importLabelShort: string;
  /** Import confirmation: `{n}` cards now, `{m}` in the file. */
  readonly importTitle: string;
  readonly importBody: string;
  readonly importConfirm: string;
  /** Import refused: the first validation error follows; a file that is not JSON. */
  readonly importFailed: string;
  readonly importNotJson: string;
  /**
   * Toolbar and icon tiles (spec 05-shell §4.1): Open, Zoom out, Share and its 2s "copied" state.
   */
  readonly open: string;
  readonly zoomOut: string;
  readonly share: string;
  readonly linkCopied: string;
  /**
   * Plus for a non-container default child type (spec 05-shell §4.2): `{type}` is its label, lower
   * case.
   */
  readonly addType: string;
  /** The last icon cell of a thumbnail with more children than fit: `{n}` more. */
  readonly moreCards: string;
  /**
   * A container's thumbnail preview of its children (decision 189): the Settings label, the three
   * previews' names and the table preview's column headers.
   */
  readonly previewLabel: string;
  readonly previewNames: Readonly<Record<ChildPreview, string>>;
  readonly previewTitle: string;
  readonly previewType: string;
  readonly previewChanged: string;
  /** A tile's rollup count (decision 181): its tooltip and accessible text, one and `{n}` cards. */
  readonly childCountOne: string;
  readonly childCount: string;
  /** Live region (spec 05-shell §6.1): a focus change, an undo, a delete, a pin. */
  readonly opened: string;
  readonly undid: string;
  readonly cannotUndo: string;
  /** After a redo (decision 284): `{title}` the title of the tool applied again. */
  readonly redid: string;
  readonly cannotRedo: string;
  readonly deleted: string;
  readonly pinned: string;
  readonly unpinned: string;
  /**
   * Live region (spec 05-shell §6.1): an assistant write, `{tool}` its tool's title, `{target}` the
   * card's.
   */
  readonly assistantCalled: string;
  /** The delete dialog's last sentence and its button. */
  readonly undoHint: string;
  readonly deleteConfirm: string;
  /**
   * The registry's confirmation dialog (spec 07-commands §4): its accept button and arguments
   * disclosure, its title (`{title}` the tool's), who asks per caller kind (`{who}` below), the
   * sentence for a call (`{tool}` the tool's title; `confirmRunOn` with `{card}` the target's
   * number and title) and for an open-link request (`{url}`), and the disclosure's Show all / Show
   * less toggle.
   */
  readonly allow: string;
  readonly allowSession: string;
  readonly allowAlways: string;
  readonly confirmDetails: string;
  readonly confirmTitle: string;
  readonly confirmCallers: Readonly<Record<CallerKind, string>>;
  readonly confirmRun: string;
  readonly confirmRunOn: string;
  readonly confirmOpenLink: string;
  readonly showAll: string;
  readonly showLess: string;
  /** The share fallback dialog's title (spec 06-persistence-sync §9.3). */
  readonly copyLinkTitle: string;
  /**
   * The workspace menu (spec 05-shell §1.2): its name, the panel header's `{title}` form, its
   * groups.
   */
  readonly workspaceMenu: string;
  readonly workspaceMenuOf: string;
  /**
   * More than one workspace (decision 108): the menu group, "New workspace…",
   * "Manage workspaces…" and its dialog, the switch's announcement, an unknown `#/w/<ws>`, delete,
   * the palette's switch entry, the new workspace's title field and root type, the active and pending markers,
   * the import's two choices.
   */
  readonly workspacesGroup: string;
  readonly newWorkspace: string;
  readonly manageWorkspaces: string;
  readonly manageWorkspacesTitle: string;
  readonly openedWorkspace: string;
  readonly workspaceNotFound: string;
  readonly deleteWorkspace: string;
  readonly deleteWorkspaceConfirm: string;
  readonly switchToWorkspace: string;
  /** The palette's tenant switch (spec 07-commands §5.1), with more than one tenant. */
  readonly switchToTenant: string;
  readonly newWorkspacePlaceholder: string;
  readonly newWorkspaceRootType: string;
  readonly addWorkspace: string;
  readonly activeWorkspaceBadge: string;
  readonly workspacePending: string;
  readonly importIntoNew: string;
  readonly importIntoCurrent: string;
  /**
   * Tenants and members (decisions 317–319): the workspace menu's Tenants group ("Tenants ·
   * {name}", the account), a tenant switch's announcement, the tenant picker, Manage workspaces'
   * tabs, the Members tab (scope, rows, invite, the read-only and inherited reasons, the inline
   * refusals) and the tenant roles; the empty state's title and text.
   */
  readonly tenantsGroup: string;
  readonly openedTenant: string;
  readonly tenantPicker: string;
  readonly workspacesTab: string;
  readonly membersTab: string;
  readonly membersScope: string;
  readonly membersScopeWorkspace: string;
  readonly membersScopeTenant: string;
  readonly membersEmpty: string;
  readonly membersLoading: string;
  readonly membersYou: string;
  readonly memberRoleOf: string;
  readonly memberRemove: string;
  readonly memberRemoveOf: string;
  readonly memberInviteEmail: string;
  readonly memberInviteRole: string;
  readonly memberInvite: string;
  readonly memberReadOnly: string;
  readonly memberInherited: string;
  readonly membersLastOwner: string;
  readonly membersLastAdmin: string;
  readonly membersNotAllowed: string;
  readonly membersFailed: string;
  readonly roleMember: string;
  readonly roleAdmin: string;
  readonly emptyTenantTitle: string;
  readonly emptyTenantBody: string;
  readonly navigateGroup: string;
  readonly themeGroup: string;
  readonly layoutGroup: string;
  readonly themeDark: string;
  readonly themeLight: string;
  readonly themeSystem: string;
  readonly switchToDark: string;
  readonly switchToLight: string;
  /** The navigation panel (spec 05-shell §2.3). */
  readonly workspaceNav: string;
  readonly showPanel: string;
  readonly hidePanel: string;
  readonly keepPanelOpen: string;
  /** The panel's resize handle (decision 206). */
  readonly resizePanel: string;
  /**
   * A tile's resize handle (spec 05-shell §1.6): its name (`{title}` the card), its value
   * (`{cols}`, `{rows}`).
   */
  readonly resizeTile: string;
  readonly tileSpanText: string;
  /**
   * A canvas tile's move handle (spec 05-shell §1.7): its name (`{title}` the card), its position
   * (`{x}`, `{y}`, 1-based).
   */
  readonly moveTile: string;
  readonly tilePositionText: string;
  readonly jumpShort: string;
  readonly pinnedSection: string;
  readonly recentSection: string;
  /** The breadcrumb's collapsed middle (spec 05-shell §2.2). */
  readonly hiddenPath: string;
  readonly showHiddenPath: string;
  /** Tooltip of an editable title. */
  readonly clickToRename: string;
  /** The recommended-actions group (DS §3.9). */
  readonly suggestedActions: string;
  /**
   * The Invalid data fallback's raw JSON and its reset (spec 02-card-types §2.1); `{type}` in the
   * body.
   */
  readonly storedData: string;
  readonly resetData: string;
  readonly resetDataBody: string;
  readonly reset: string;
  /** Save status (spec 06-persistence-sync §1.1): the indicator and the banner. */
  readonly saved: string;
  readonly notSaved: string;
  readonly saveError: string;
  /**
   * The persisted size warning banner (spec 05-shell §10): the serialised workspace is over 4MB
   * (local storage only).
   */
  readonly sizeWarning: string;
  /**
   * The banner while a backend's device cache could not be written (spec 06-persistence-sync §1.3,
   * decision 268): unsynced edits may not survive a reload.
   */
  readonly cacheFailed: string;
  /**
   * Sync status with a backend (spec 06-persistence-sync §1.1, §7): the indicator's states, `{n}` a
   * count; the conflict dialog; the sign-in link of a 401.
   */
  readonly syncing: string;
  readonly offline: string;
  readonly offlinePending: string;
  readonly offlinePendingOne: string;
  readonly conflicts: string;
  readonly conflictsOne: string;
  readonly conflictTitle: string;
  readonly conflictBody: string;
  /** `{fields}`: the field names that differ. */
  readonly conflictFields: string;
  readonly keepMine: string;
  readonly keepTheirs: string;
  readonly signIn: string;
  /**
   * Local edits a delete on another device overrode (spec 06-persistence-sync §7); `{title}`,
   * `{n}`.
   */
  readonly syncDroppedOne: string;
  readonly syncDropped: string;
  /**
   * Mutations the server refused (spec 06-persistence-sync §7 `rejected`): a move that would make a
   * cycle, a card whose parent or itself was deleted, any other Problem (`{reason}`, its title);
   * `{n}` of them.
   */
  readonly syncRejectedCycle: string;
  readonly syncRejectedDeleted: string;
  readonly syncRejected: string;
  readonly syncRejectedMany: string;
  /** The boot failure (spec 09-architecture §5): a failed load and its retry. */
  readonly bootFailed: string;
  readonly tryAgain: string;
  /** Note views (spec 02-card-types §4). */
  readonly noteText: string;
  readonly notePlaceholder: string;
  readonly noteEmpty: string;
  /** The declarative UI card (flag `assistant.a2ui`, spec 08-assistant §4) without components. */
  readonly a2uiEmpty: string;
  /**
   * File views (spec 02-card-types §4, decision 164): its buttons, a card without a file, the
   * message while the backend stores no files, an upload in progress; `{name}` the file name.
   */
  readonly fileDownload: string;
  readonly fileReplace: string;
  readonly fileUpload: string;
  readonly fileNone: string;
  readonly fileUnavailable: string;
  readonly fileUploading: string;
  readonly filePreview: string;
  /**
   * The trash (spec 02-card-types §4, 05-shell §4.6, DS §3.11): the Plus entry, its view and tile,
   * link and pin badges, the drop highlight. `{n}` a count, `{date}` a local date, `{path}` a home
   * path.
   */
  readonly trashLabel: string;
  readonly trashEmpty: string;
  readonly trashEmptyBody: string;
  readonly trashEmptyBodyOne: string;
  readonly trashItems: string;
  readonly trashItemsOne: string;
  readonly trashNextPurge: string;
  readonly trashedFrom: string;
  readonly trashedAgo: string;
  readonly trashedAgoOne: string;
  readonly trashedToday: string;
  readonly purgeIn: string;
  readonly restore: string;
  readonly deletePermanently: string;
  /**
   * The delete button of a trash or archive row (default "Delete", short enough for the dock's
   * 280px beside Restore); the confirmation keeps `deletePermanentlyTitle`. An app sets its own
   * label through `strings`.
   */
  readonly binDelete: string;
  readonly emptyTrash: string;
  /** The trash's own list of its items, the first choice of its layout picker (decision 188). */
  readonly trashLayoutItems: string;
  /**
   * A bin item's facts as table column headers in a bin's layout (decision 198): where Restore puts
   * it, when it entered the bin (`binArchivedColumn` in an archive) and its removal date.
   */
  readonly binFromColumn: string;
  readonly binDeletedColumn: string;
  readonly binArchivedColumn: string;
  readonly binPurgeColumn: string;
  readonly retentionLabel: string;
  readonly retentionUnit: string;
  /** The retention field's error for a value outside 1–365. */
  readonly retentionRange: string;
  readonly inTrash: string;
  readonly inTrashBody: string;
  /**
   * Archives (spec 05-shell §4.7): the pin and link badge, the bin list's heading and empty text,
   * an item's age, and the live region after an archive (`{title}`; `{n}` cards).
   */
  readonly inArchive: string;
  readonly archiveLabel: string;
  readonly archiveEmpty: string;
  readonly archivedAgo: string;
  readonly archivedAgoOne: string;
  readonly archivedToday: string;
  readonly archived: string;
  readonly archivedMany: string;
  /**
   * The History dialog (spec 07-commands §7.3, decision 162): its title (`{title}` the card), the
   * subtree switch, the empty list, an entry's Restore, the notice after a restore (`{title}`), and
   * the changed fields' names.
   */
  readonly historyTitle: string;
  readonly historySubtree: string;
  readonly historyEmpty: string;
  readonly historyRestore: string;
  readonly historyRestored: string;
  readonly historyFields: Readonly<Record<string, string>>;
  readonly dropToTrash: string;
  /** Permanent delete and Empty trash dialogs (no undo hint). */
  readonly deletePermanentlyTitle: string;
  readonly deletePermanentlyBody: string;
  readonly deletePermanentlyBodyOne: string;
  readonly deletePermanentlyBodyLeaf: string;
  readonly emptyTrashTitle: string;
  readonly emptyTrashBody: string;
  readonly emptyTrashBodyOne: string;
  /**
   * Live region: trash, restore (`{parent}`), permanent delete, empty, purge, a failed `onDelete`.
   */
  readonly trashed: string;
  readonly restored: string;
  readonly deletedPermanently: string;
  readonly emptied: string;
  readonly purged: string;
  readonly purgedOne: string;
  readonly onDeleteFailed: string;
  /**
   * App cards (spec 02-card-types §5): the "Add app…" field, the Settings source form, and the
   * host's wording (`appHostWords`): its Reload, not-responding banner, empty frame and link
   * confirmation title.
   */
  readonly appAdd: string;
  readonly appAddButton: string;
  readonly appAddHint: string;
  /** The app URL input's placeholder (a format hint). */
  readonly appAddPlaceholder: string;
  readonly appUrl: string;
  readonly appHtml: string;
  readonly appConnect: string;
  readonly appResources: string;
  readonly appApply: string;
  readonly appApplied: string;
  readonly appReload: string;
  readonly appNotResponding: string;
  readonly appNone: string;
  readonly appOpenLink: string;
  /**
   * Palette titles by tool name ("workspace.card.delete" → "Delete"), or by tool and the focused
   * card's type, which wins ("workspace.card.rename:task" → "Rename task").
   */
  readonly commandTitles: Readonly<Partial<Record<string, string>>>;
  /**
   * Refusals by code (core `RefusalCode`), worded from their params; a code left out shows the
   * default English reason. A card type's own `messages` take precedence.
   */
  readonly refusals: RefusalStrings;
  /**
   * The Share dialog (spec 06-persistence-sync §9.3, L4): its title (`{title}` the card), the
   * caller's role, the roles, People (grants; `{title}` the ancestor holding an inherited one,
   * `{name}` a person), Link access (`{date}` a local date), the inline errors (`{reason}` a
   * Problem title), and the stage notice of an expired `#/s/<token>` link; the card menu's "Share…"
   * (L4, spec 05-shell §3).
   */
  readonly shareMenu: string;
  readonly shareTitle: string;
  readonly shareYourRole: string;
  readonly shareNoRole: string;
  readonly roleViewer: string;
  readonly roleEditor: string;
  readonly roleOwner: string;
  readonly sharePeople: string;
  readonly shareNobody: string;
  readonly shareInherited: string;
  readonly shareRoleOf: string;
  readonly shareRemove: string;
  readonly shareEmail: string;
  readonly shareNewRole: string;
  readonly shareAdd: string;
  readonly shareLinks: string;
  readonly shareNoLinks: string;
  readonly shareLinkRole: string;
  readonly shareExpires: string;
  readonly shareNoExpiry: string;
  readonly shareExpiresOn: string;
  readonly shareRevoke: string;
  readonly shareCreateLink: string;
  readonly shareNewLink: string;
  readonly shareLinkCopied: string;
  readonly shareLinkShown: string;
  readonly shareOwnersOnly: string;
  readonly shareLastOwner: string;
  readonly shareFailed: string;
  readonly shareLoadFailed: string;
  readonly linkExpired: string;
  /**
   * The dock (spec 05-shell §1.4): the card menu's Dock to side / Undock, also the dock's close
   * button; the docked card's placeholder tile in its parent's grid (its badge, and its button
   * that moves focus into the dock), the dock's resize handle. Why a card cannot be docked is
   * `refusals.notDockable`.
   */
  readonly dockToSide: string;
  /** The card menu's item for the bottom slot, in a shell that has one (decision 239). */
  readonly dockToBottom: string;
  readonly undock: string;
  readonly docked: string;
  readonly showInDock: string;
  readonly resizeDock: string;
  /**
   * The assistant (spec 08-assistant): the workspace-menu item and `classic` top-bar button that
   * open it, the card's input, Send / Stop, the empty and unavailable states, the tool rows'
   * statuses and Undo, the turn notices (`{n}` the call budget, `{message}` the provider's error,
   * e.g. a Problem title; busy: another assistant card's turn runs), the bulk confirmation's title
   * (`{n}` the changes left) and the transcript's record of the answer to it, the link
   * confirmation's title and the row shown while a turn waits for text (`{n}` its seconds).
   */
  readonly assistant: string;
  readonly assistantInput: string;
  readonly assistantAddContext: string;
  readonly assistantAddSelection: string;
  readonly assistantContext: string;
  readonly assistantScope: string;
  readonly assistantStage: string;
  readonly assistantChildren: string;
  readonly assistantRemove: string;
  readonly assistantLimit: string;
  readonly assistantOutside: string;
  readonly assistantNoCards: string;
  readonly assistantEdit: string;
  readonly assistantRetry: string;
  readonly assistantEditNote: string;
  readonly assistantCancelEdit: string;
  readonly assistantAttach: string;
  readonly assistantUploading: string;
  readonly assistantUnsupported: string;
  readonly assistantUploadFailed: string;
  readonly assistantDictate: string;
  readonly assistantRecord: string;
  readonly assistantEndRecording: string;
  readonly assistantEndDictation: string;
  readonly assistantVoiceError: string;
  readonly assistantFiles: string;
  readonly assistantTooLong: string;
  readonly assistantDropped: string;
  readonly assistantEmptySelection: string;
  readonly assistantSend: string;
  readonly assistantStop: string;
  readonly assistantEmpty: string;
  readonly assistantUnavailable: string;
  readonly assistantLoading: string;
  readonly assistantYou: string;
  readonly assistantCallRunning: string;
  readonly assistantCallDone: string;
  readonly assistantCallFailed: string;
  readonly assistantCallDeclined: string;
  readonly assistantCallOutside: string;
  readonly assistantUndo: string;
  readonly assistantUndone: string;
  readonly assistantBudget: string;
  readonly assistantStopped: string;
  readonly assistantDeclinedTurn: string;
  readonly assistantLength: string;
  readonly assistantError: string;
  readonly assistantBusy: string;
  readonly assistantBulk: string;
  readonly assistantBulkApproved: string;
  readonly assistantBulkDeclined: string;
  readonly assistantOpenLink: string;
  readonly assistantThinking: string;
  /**
   * Notices (spec 05-shell §5): the toast stack's name, a toast's dismiss button, the Undo action a
   * trash, move or copy from the UI offers.
   */
  readonly notifications: string;
  readonly dismissNotice: string;
  readonly undo: string;
  /**
   * The shortcuts card (spec 05-shell §6.2): its title, group headings, a label per keymap binding
   * (core `KEYMAP` `name`) and the shell's own chords (open, card menu, pin reorder), the key-cap
   * names off Apple platforms (`keyNames`), and the single-key shortcuts checkbox
   * (`ui.singleKeys.set`).
   */
  readonly shortcutsTitle: string;
  readonly shortcutGroups: Readonly<Record<ShortcutGroup, string>>;
  readonly shortcutLabels: Readonly<Record<ShortcutName, string>>;
  readonly shortcutOpenCard: string;
  readonly shortcutCardMenu: string;
  readonly shortcutReorderPins: string;
  readonly keyNames: Readonly<Record<KeyName, string>>;
  readonly shortcutSingleKeys: string;
  /**
   * The keyboard shortcuts card's tile (decision 204): the count of shortcuts (`{n}`) and the line
   * under its rows for the `{n}` it leaves out.
   */
  readonly shortcutCount: string;
  readonly shortcutCountOne: string;
  readonly shortcutMore: string;
  /**
   * The debug card (decision 216): its title, the summary's count of debug modes (`{n}`), the
   * tile's count of modes the device offers (`{n}`, the thumbnail reads no device switches), per
   * mode its checkbox label and the line under it, and its command runner: heading, the line under
   * it, the command and arguments labels, Run, the arguments-not-an-object message, and the
   * result's label while it is a success or an error.
   */
  readonly debugTitle: string;
  readonly debugCount: string;
  readonly debugCountOne: string;
  readonly debugAvailable: string;
  readonly debugAvailableOne: string;
  readonly debugModes: Readonly<
    Record<DebugMode, { readonly label: string; readonly hint: string }>
  >;
  readonly debugCommands: string;
  readonly debugCommandsHint: string;
  readonly debugCommand: string;
  readonly debugArgs: string;
  readonly debugRun: string;
  readonly debugArgsNotObject: string;
  readonly debugResultOk: string;
  readonly debugResultError: string;
  /**
   * The tool approvals card (decision 265): its title, group headings, empty notes and Revoke
   * button.
   */
  readonly approvalsTitle: string;
  readonly approvalsEmpty: string;
  readonly approvalsGroupPolicy: string;
  readonly approvalsGroupSession: string;
  readonly approvalsGroupAlways: string;
  readonly approvalsGroupEmpty: string;
  readonly approvalsRevoke: string;
  /**
   * The tool approvals card's permission table (spec 07-commands §4.3, decision 273), worded for
   * the user: its heading and intro, the caller filter, column heads, caller names and hints, what
   * a tool does (`kind`), each cell state with its hint, the grant buttons, group headings (a card
   * type's own group is its type name) and the per-caller summary (`{asked}` of `{total}`).
   */
  readonly permissionsHeading: string;
  readonly permissionsIntro: string;
  readonly permissionsShow: string;
  readonly permissionsEveryone: string;
  readonly permissionsChangesOnly: string;
  readonly permissionsAction: string;
  readonly permissionsEffect: string;
  readonly permissionsCallers: Readonly<Record<AgentCaller, string>>;
  readonly permissionsCallerHints: Readonly<Record<AgentCaller, string>>;
  readonly permissionsKinds: Readonly<Record<ToolPermissionRow["kind"], string>>;
  readonly permissionsStates: Readonly<Record<ToolPermissionState, string>>;
  readonly permissionsStateHints: Readonly<Record<ToolPermissionState, string>>;
  readonly permissionsAllowSession: string;
  readonly permissionsAllowAlways: string;
  readonly permissionsAskAgain: string;
  readonly permissionsGroups: Readonly<
    Record<Exclude<(typeof TOOL_GROUPS)[number], "types">, string>
  >;
  readonly permissionsSummary: string;
  readonly permissionsSummaryNone: string;
  /**
   * The activity card (spec 05-shell §5.2, decision 187): its label, the empty list, the tile's
   * count of recent changes (`{n}`), who made a change (`ui` is "You"). Undo is `undo`.
   */
  readonly activityTitle: string;
  readonly activityEmpty: string;
  readonly activityCount: string;
  readonly activityCountOne: string;
  readonly activityActors: Readonly<Record<ActorKind, string>>;
  /** A card an activity entry of the backend's feed names that is no longer here. */
  readonly activityCardGone: string;
  /**
   * Notifications: the bell (`inboxUnread` with `{n}`) and its inbox, and the
   * Notifications settings: channels made from the backend's connectors (`connectChannel`,
   * `testSent`, `channelSaved` with `{title}`), each editable (`secretKept` the placeholder of a
   * secret field, empty = unchanged); the workspace's channels for its owners
   * (`workspaceChannels*`); the preferences matrix (rows `notificationKinds` by kind, `*` =
   * every other kind; columns `channelInApp`, `channelWebPush` and the channels), the digest
   * and quiet hours, and push on this device. `settingsFailed` with `{message}`.
   */
  readonly inboxButton: string;
  readonly inboxUnread: string;
  readonly inboxTitle: string;
  readonly inboxEmpty: string;
  readonly inboxMore: string;
  readonly markRead: string;
  readonly markAllRead: string;
  readonly removeNotification: string;
  readonly notificationSettingsMenu: string;
  readonly notificationSettingsTitle: string;
  readonly channelsHeading: string;
  readonly channelsEmpty: string;
  readonly channelKind: string;
  readonly channelName: string;
  readonly addChannel: string;
  readonly connectChannel: string;
  readonly testChannel: string;
  readonly testSent: string;
  readonly removeChannel: string;
  readonly editChannel: string;
  readonly saveChannel: string;
  readonly cancelEdit: string;
  readonly channelEnabled: string;
  readonly channelOff: string;
  readonly channelSaved: string;
  readonly secretKept: string;
  readonly workspaceChannelsHeading: string;
  readonly workspaceChannelsHint: string;
  readonly workspaceChannelsEmpty: string;
  readonly channelInApp: string;
  readonly channelWebPush: string;
  readonly fieldRequired: string;
  readonly fieldInvalid: string;
  readonly preferencesHeading: string;
  readonly notificationKinds: Readonly<Record<string, string>>;
  readonly digestLabel: string;
  readonly digestOptions: Readonly<Record<"instant" | "hourly" | "daily", string>>;
  readonly quietHours: string;
  readonly quietFrom: string;
  readonly quietTo: string;
  readonly quietZone: string;
  readonly savePreferences: string;
  readonly preferencesSaved: string;
  readonly pushHeading: string;
  readonly pushEnable: string;
  readonly pushDisable: string;
  readonly pushOn: string;
  readonly pushDenied: string;
  readonly pushUnavailable: string;
  readonly settingsFailed: string;
  /**
   * Card watches (plan decision 103): the card menu's and the palette's `watch` / `unwatch`, the
   * "Watch subtree" checkbox item `watchSubtree` (palette: `watchSubtreeCommand`); the
   * Notification settings' "Watching" list (`watchingHeading`, `watchingEmpty`; a row's
   * `watchingSubtree` mark, `watchingInaccessible` for a card the user can no longer read,
   * `watchingCardGone` as the title of a card not here).
   */
  readonly watch: string;
  readonly unwatch: string;
  readonly watchSubtree: string;
  readonly watchSubtreeCommand: string;
  readonly watchingHeading: string;
  readonly watchingEmpty: string;
  readonly watchingSubtree: string;
  readonly watchingInaccessible: string;
  readonly watchingCardGone: string;
  /**
   * "Export as Markdown" (spec 06-persistence-sync §3) and the workspace menu's "Templates" (spec
   * 02-card-types §4).
   */
  readonly exportMarkdown: string;
  readonly templatesMenu: string;
  /** Plus and the palette: a template, `{title}` its title (spec 05-shell §4.2). */
  readonly newFromTemplate: string;
}

/** `strings.refusals`: a function per refusal code, from its params to the app's text. */
export type RefusalStrings = Readonly<
  Partial<Record<RefusalCode, (params: RefusalParams) => string>>
>;

export const DEFAULT_SHELL_STRINGS: ShellStrings = {
  addCard: "Add card",
  cardActions: "Card actions",
  cardToolbar: "Card toolbar",
  jumpPlaceholder: "Jump to card…",
  searchHint: "Type to search card titles.",
  noCommandsMatch: "No commands match.",
  commandsSection: "Commands",
  contentSection: "In content",
  switcherCurrent: "Current",
  switcherIn: "{title}, in {path}",
  switcherCurrentName: "{title}, current",
  resultCount: "{n} results",
  resultCountOne: "1 result",
  commandBack: "Back",
  commandRun: "Run",
  commandFailed: "The command failed",
  fieldChoose: "Choose a {label}",
  fieldMissing: "{label} is required",
  fieldNotNumber: "{label} must be a number",
  fieldProblem: "{label} {problem}",
  noTitleMatches: "No cards or commands match.",
  cardsSection: "Cards",
  cardsIn: "Cards in {title}",
  cardPath: "Card path",
  deleteTitle: "Delete card?",
  deleteBody: "Delete '{title}' and {n} cards inside it?",
  deleteBodyOne: "Delete '{title}' and 1 card inside it?",
  deleteBodyLeaf: "Delete '{title}'?",
  titleLabel: "Card title",
  renderFailed: "This card failed to render",
  reload: "Reload card",
  notFound: "Card not found",
  copyId: "Copy card ID",
  idCopied: "Card ID copied",
  linkLabel: "Card link",
  linkNote: "This link opens the card only in a browser profile that has this workspace.",
  typeNames: {},
  workspaceEmpty: "Welcome to ChloroFilOS. This workspace is empty.",
  containerEmpty: "This nested card is empty.",
  settingsUuid: "UUID",
  settingsType: "Type",
  settingsUnknownType: "Unknown type {type}",
  settingsNumber: "Number",
  settingsRootNumber: "— (the workspace root)",
  settingsHomePath: "Home path",
  settingsChildCount: "{direct} direct, {all} in all",
  settingsChildren: "Cards inside",
  settingsLinks: "Links to this card",
  unknownTypeTitle: "Unknown type {type}",
  unknownTypeBody:
    "This app has no card type “{type}”. The card’s data is kept as it is; you can still rename, move or delete the card.",
  invalidDataTitle: "Invalid data",
  invalidDataBody:
    "This card’s data does not fit its type ({type}). It is shown below as stored; nothing has been changed.",
  resetDataTitle: "Reset this card’s data?",
  dismissSuggestions: "Dismiss suggestions",
  layoutCards: "Cards",
  layoutClassic: "Classic",
  cardMenuOf: "Actions for {title}",
  rename: "Rename",
  pinToPanel: "Pin to panel",
  unpinFromPanel: "Unpin from panel",
  tileSize: "Size",
  tileSizeOf: "Size of {title}",
  tileSpanLine: "{cols}×{rows}",
  tileSizeReset: "Reset to default",
  tileSizeForWidth: "For this width",
  tileShapeRect: "Rectangle",
  tileShapeCircle: "Circle",
  tileShapePill: "Pill",
  tileShapeHexagon: "Hexagon",
  moveUp: "Move up",
  moveDown: "Move down",
  copyLink: "Copy link",
  moveTo: "Move to…",
  duplicate: "Duplicate",
  archive: "Archive",
  history: "History",
  settings: "Settings",
  deleteCard: "Delete",
  addNote: "Add note",
  importWorkspace: "Import workspace…",
  moveTitle: "Move “{title}” to…",
  copyTitle: "Copy “{title}” to…",
  linkPickerTitle: "Link to an existing card",
  pickerMode: "Move or copy",
  pickerMove: "Move",
  pickerCopy: "Copy",
  pickerList: "Cards",
  pickerRowIn: "in",
  pickerFilter: "Filter cards",
  linkExisting: "Link to existing card…",
  cancel: "Cancel",
  confirm: "Confirm",
  pickLabel: "Choose",
  pageHeldMore: "{reason} (+{n} more)",
  close: "Close",
  linkBadge: "Link",
  linkBroken: "Target deleted",
  linkBrokenBody: "The card this link pointed to has been deleted.",
  linkNoAccess: "No access",
  openTarget: "Open target",
  queryIn: "Cards in {title}",
  queryMatches: "{n} matching cards",
  queryMatchesOne: "1 matching card",
  queryNone: "No matching cards",
  queryMore: "{n} more not shown",
  queryTypes: "Card types",
  queryAnyType: "Any type when none is ticked",
  queryFilters: "Fact filters",
  queryField: "Field",
  queryFact: "Fact",
  queryOp: "Comparison",
  queryValue: "Value",
  queryAddFilter: "Add filter",
  queryRemoveFilter: "Remove filter {filter}",
  querySort: "Sort",
  querySortNone: "Outline order",
  querySortAsc: "Ascending",
  querySortDesc: "Descending",
  queryGroup: "Group",
  queryGroupNone: "No groups",
  queryColumns: "Columns",
  queryAddColumn: "Add column",
  queryRemoveColumn: "Remove column {column}",
  layoutLabel: "Layout",
  layoutNames: {
    grid: "Grid",
    icons: "Icons",
    list: "List",
    table: "Table",
    tabs: "Tabs",
    board: "Board",
    calendar: "Calendar",
    timeline: "Timeline",
    canvas: "Canvas",
  },
  layoutNone: "None",
  layoutBy: "Lanes by",
  layoutDate: "Date",
  layoutStart: "Start",
  layoutEnd: "End",
  layoutDropAction: "Drop action",
  layoutPrevMonth: "Previous month",
  layoutNextMonth: "Next month",
  layoutUndated: "{n} without a date",
  layoutTitleColumn: "Title",
  layoutEditCell: "{column} of {title}",
  layoutEmpty: "No cards",
  closeTab: "Close tab",
  tabsMore: "+{n} more",
  layoutSourceGroups: { fact: "Facts", meta: "Card", field: "Fields" },
  layoutMetaNames: {
    id: "ID",
    type: "Type",
    title: "Title",
    number: "Number",
    parentId: "Parent",
    createdAt: "Created",
    createdBy: "Created by",
    updatedAt: "Updated",
    updatedBy: "Updated by",
  },
  layoutCustom: "Custom…",
  layoutCustomOf: "{setting}: custom field",
  layoutNoDropAction: "None",
  layoutGridSettings: { fit: "Fit to rows", packing: "Packing", spans: "Tile sizes" },
  layoutGridDefault: "Default",
  layoutTabsClose: "Closing a tab",
  layoutTabsCloseValues: { trash: "Moves it to the trash", delete: "Deletes it permanently" },
  layoutTabsNewTab: "New card button",
  layoutTabsNewTabValues: { shown: "Shown", hidden: "Hidden" },
  layoutGridValues: {
    fit: { row: "Fit rows", none: "Keep sizes" },
    packing: { ordered: "In order", dense: "Fill gaps" },
    spans: { on: "Sized", off: "Uniform" },
  },
  layoutGridNumbers: {
    column: "Column width (px)",
    row: "Row height (px)",
    gap: "Gap (px)",
    maxCols: "Max columns",
    maxRows: "Max rows",
  },
  layoutGridNumberProblem: "{min} or more",
  layoutGridNumberRange: "Whole number {min}–{max}",
  layoutColumns: "Columns",
  layoutColumnAdd: "Add column",
  layoutColumnRemove: "Remove column {name}",
  layoutColumnsReset: "Default columns",
  layoutLanes: "Lanes",
  layoutLaneOf: "Lane {n}",
  layoutLaneNew: "New lane",
  layoutLaneAdd: "Add lane",
  layoutLaneRemove: "Remove lane {name}",
  layoutLanesReset: "Lanes from the data",
  layoutLaneTaken: "{name} is already a lane",
  layoutMoveUp: "Move {name} up",
  layoutMoveDown: "Move {name} down",
  selectedCount: "{n} selected",
  bulkActions: "Selected cards",
  bulkMenuOf: "Actions for {n} selected cards",
  clearSelection: "Clear selection",
  moveManyTitle: "Move {n} cards to…",
  copyManyTitle: "Copy {n} cards to…",
  trashedMany: "Moved {n} cards to the trash",
  movedMany: "Moved {n} cards to {parent}",
  fieldsHeading: "Fields",
  fieldsSave: "Save fields",
  moved: "Moved {title} to {parent}",
  copied: "Copied {n} cards",
  copiedOne: "Copied 1 card",
  deleteLinks: "{n} link cards will point to nothing.",
  deleteLinksOne: "1 link card will point to nothing.",
  dataGroup: "Data",
  exportLabel: "Export",
  importLabel: "Import…",
  importLabelShort: "Import",
  importTitle: "Replace the workspace?",
  importBody: "Replace the current workspace ({n} cards) with the imported one ({m} cards)?",
  importConfirm: "Replace",
  importFailed: "This file cannot be imported",
  importNotJson: "The file is not JSON.",
  open: "Open",
  zoomOut: "Zoom out",
  share: "Share",
  linkCopied: "Link copied",
  addType: "Add {type}",
  moreCards: "+{n} more",
  previewLabel: "Tile preview",
  previewNames: { icons: "Icons", list: "List", table: "Table" },
  previewTitle: "Title",
  previewType: "Type",
  previewChanged: "Changed",
  childCountOne: "1 card",
  childCount: "{n} cards",
  opened: "Opened {title}, level {n}",
  undid: "Undid {title}",
  cannotUndo: "Cannot undo",
  redid: "Redid {title}",
  cannotRedo: "Cannot redo",
  deleted: "Deleted {title}",
  pinned: "Pinned {title}",
  unpinned: "Unpinned {title}",
  assistantCalled: "Assistant: {tool} {target}",
  undoHint: "You can undo this on this device.",
  deleteConfirm: "Delete",
  allow: "Allow",
  allowSession: "Allow for this session",
  allowAlways: "Always allow",
  confirmDetails: "Details",
  confirmTitle: "Allow “{title}”?",
  confirmCallers: {
    ui: "You are about",
    assistant: "The assistant wants",
    iframe: "An app card wants",
    card: "A card wants",
    external: "An external agent wants",
  },
  confirmRun: "{who} to run {tool}.",
  confirmRunOn: "{who} to run {tool} on {card}.",
  confirmOpenLink: "{who} to open {url}.",
  showAll: "Show all",
  showLess: "Show less",
  copyLinkTitle: "Copy link",
  workspaceMenu: "Workspace menu",
  workspaceMenuOf: "Workspace menu: {title}",
  workspacesGroup: "Workspaces",
  newWorkspace: "New workspace…",
  manageWorkspaces: "Manage workspaces…",
  manageWorkspacesTitle: "Manage workspaces",
  openedWorkspace: "Opened {title}",
  workspaceNotFound: "Workspace not found",
  deleteWorkspace: "Delete workspace",
  deleteWorkspaceConfirm: "Delete workspace {title}? Cards in it will be permanently deleted.",
  switchToWorkspace: "Switch to workspace ▸ {title}",
  switchToTenant: "Switch to tenant ▸ {name}",
  newWorkspacePlaceholder: "Workspace title",
  newWorkspaceRootType: "Root type",
  addWorkspace: "Add",
  activeWorkspaceBadge: "Active",
  workspacePending: "Not synced yet",
  importIntoNew: "Import as new workspace",
  importIntoCurrent: "Replace current workspace",
  tenantsGroup: "Tenants · {name}",
  openedTenant: "Opened {tenant}: {title}",
  tenantPicker: "Tenant",
  workspacesTab: "Workspaces",
  membersTab: "Members",
  membersScope: "Members of",
  membersScopeWorkspace: "This workspace",
  membersScopeTenant: "The tenant",
  membersEmpty: "No members",
  membersLoading: "Loading members…",
  membersYou: "You",
  memberRoleOf: "Role of {name}",
  memberRemove: "Remove",
  memberRemoveOf: "Remove {name}",
  memberInviteEmail: "Email address",
  memberInviteRole: "Role",
  memberInvite: "Invite",
  memberReadOnly: "Only an owner or a tenant admin can change members",
  memberInherited: "This role comes from the tenant or a group",
  membersLastOwner: "The workspace needs at least one owner.",
  membersLastAdmin: "The tenant needs at least one admin.",
  membersNotAllowed: "You are not allowed to change these members.",
  membersFailed: "Not changed: {reason}",
  roleMember: "Member",
  roleAdmin: "Admin",
  emptyTenantTitle: "No workspaces in {tenant}",
  emptyTenantBody: "There is no workspace here you can open. Create one to start.",
  navigateGroup: "Navigate",
  themeGroup: "Theme",
  layoutGroup: "Layout",
  themeDark: "Dark",
  themeLight: "Light",
  themeSystem: "System",
  switchToDark: "Switch to dark theme",
  switchToLight: "Switch to light theme",
  workspaceNav: "Workspace",
  showPanel: "Show navigation panel",
  hidePanel: "Hide navigation panel",
  keepPanelOpen: "Keep panel open",
  resizePanel: "Resize navigation panel",
  resizeTile: "Resize {title}",
  tileSpanText: "{cols} by {rows}",
  moveTile: "Move {title}",
  tilePositionText: "column {x}, row {y}",
  jumpShort: "Jump to…",
  pinnedSection: "Pinned",
  recentSection: "Recent",
  hiddenPath: "Hidden path",
  showHiddenPath: "Show hidden path",
  clickToRename: "Click to rename",
  suggestedActions: "Suggested actions",
  storedData: "Stored data",
  resetData: "Reset to default",
  resetDataBody:
    "The stored data is replaced with the {type} default. You can undo this on this device.",
  reset: "Reset",
  saved: "Saved",
  notSaved: "Not saved",
  saveError: "Not saved — storage full or unavailable. Export your workspace.",
  sizeWarning: "Storage almost full — the workspace is over 4MB. Export your workspace.",
  cacheFailed:
    "This device's offline copy could not be saved. Changes not yet synced may not survive a reload.",
  syncing: "Syncing…",
  offline: "Offline",
  offlinePending: "Offline — {n} changes pending",
  offlinePendingOne: "Offline — 1 change pending",
  conflicts: "{n} conflicts",
  conflictsOne: "1 conflict",
  conflictTitle: "Changed elsewhere too",
  conflictBody:
    "These cards were also changed on another device. Its version is shown; keep yours to replace it.",
  conflictFields: "Changed on both: {fields}",
  keepMine: "Keep mine",
  keepTheirs: "Keep theirs",
  signIn: "Sign in",
  syncDroppedOne: "{title} was deleted on another device; your change to it was not kept.",
  syncDropped: "{n} cards were deleted on another device; your changes to them were not kept.",
  syncRejectedCycle: "Moved elsewhere: {title}",
  syncRejectedDeleted: "Card was deleted: {title}",
  syncRejected: "{title} was not synced: {reason}",
  syncRejectedMany: "{n} changes could not be synced.",
  bootFailed: "The workspace could not be loaded",
  tryAgain: "Try again",
  noteText: "Note text",
  notePlaceholder: "Write something…",
  noteEmpty: "Empty note",
  a2uiEmpty: "Nothing to show yet",
  fileDownload: "Download",
  fileReplace: "Replace file",
  fileUpload: "Upload file",
  fileNone: "No file yet.",
  fileUnavailable: "This file is stored on a backend that is not available.",
  fileUploading: "Uploading…",
  filePreview: "Preview of {name}",
  trashLabel: "Trash",
  trashEmpty: "The trash is empty.",
  trashEmptyBody: "Deleted cards stay here for {n} days.",
  trashEmptyBodyOne: "Deleted cards stay here for 1 day.",
  trashItems: "{n} items",
  trashItemsOne: "1 item",
  trashNextPurge: "Next removal {date}",
  trashedFrom: "From {path}",
  trashedAgo: "Deleted {n} days ago",
  trashedAgoOne: "Deleted 1 day ago",
  trashedToday: "Deleted today",
  purgeIn: "Removed for good on {date}",
  restore: "Restore",
  deletePermanently: "Delete permanently",
  binDelete: "Delete",
  emptyTrash: "Empty trash",
  trashLayoutItems: "Items",
  binFromColumn: "From",
  binDeletedColumn: "Deleted",
  binArchivedColumn: "Archived",
  binPurgeColumn: "Removed for good",
  retentionLabel: "Keep deleted cards for",
  retentionUnit: "days",
  retentionRange: "Enter a whole number of days from 1 to 365.",
  inTrash: "In trash",
  inTrashBody: "The card this link points to is in the trash.",
  inArchive: "Archived",
  archiveLabel: "Archive",
  archiveEmpty: "Nothing is archived.",
  archivedAgo: "Archived {n} days ago",
  archivedAgoOne: "Archived 1 day ago",
  archivedToday: "Archived today",
  archived: "Archived {title}",
  archivedMany: "Archived {n} cards",
  historyTitle: "History of {title}",
  historySubtree: "Include the cards inside",
  historyEmpty: "No changes recorded.",
  historyRestore: "Restore this version",
  historyRestored: "Restored an earlier version of {title}",
  historyFields: {
    title: "title",
    autoTitle: "automatic title",
    data: "content",
    capabilities: "capabilities",
    tile: "tile size",
    binned: "bin",
    place: "place",
    created: "created",
    deleted: "deleted",
  },
  dropToTrash: "Drop to move to the trash",
  deletePermanentlyTitle: "Delete permanently?",
  deletePermanentlyBody: "Delete '{title}' and {n} cards inside it? This cannot be undone.",
  deletePermanentlyBodyOne: "Delete '{title}' and 1 card inside it? This cannot be undone.",
  deletePermanentlyBodyLeaf: "Delete '{title}'? This cannot be undone.",
  emptyTrashTitle: "Empty the trash?",
  emptyTrashBody: "Permanently delete {n} items? This cannot be undone.",
  emptyTrashBodyOne: "Permanently delete 1 item? This cannot be undone.",
  trashed: "Moved {title} to the trash",
  restored: "Restored {title} to {parent}",
  deletedPermanently: "Deleted {title} permanently",
  emptied: "Emptied the trash",
  purged: "Removed {n} items from the trash",
  purgedOne: "Removed 1 item from the trash",
  onDeleteFailed: "Cleanup after deleting {title} failed",
  appAdd: "Add app…",
  appAddButton: "Add app",
  appAddHint: "An https address, or paste an HTML app in Settings.",
  appAddPlaceholder: "https://",
  appUrl: "App URL",
  appHtml: "Or paste an HTML app (replaces the URL)",
  appConnect: "May connect to (https origins, one per line)",
  appResources: "May load resources from (https origins, one per line)",
  appApply: "Apply",
  appApplied: "Applied",
  appReload: "Reload",
  appNotResponding: "App not responding",
  appNone: "No app",
  appOpenLink: "Open link",
  commandTitles: {},
  refusals: {},
  shareMenu: "Share…",
  shareTitle: "Share {title}",
  shareYourRole: "Your role: {role}",
  shareNoRole: "You have no role on this card",
  roleViewer: "Viewer",
  roleEditor: "Editor",
  roleOwner: "Owner",
  sharePeople: "People",
  shareNobody: "No one has been given access here.",
  shareInherited: "from {title}",
  shareRoleOf: "Role of {name}",
  shareRemove: "Remove",
  shareEmail: "Email",
  shareNewRole: "Role",
  shareAdd: "Add",
  shareLinks: "Link access",
  shareNoLinks: "No active links.",
  shareLinkRole: "Link role",
  shareExpires: "Expires (optional)",
  shareNoExpiry: "No expiry",
  shareExpiresOn: "Expires {date}",
  shareRevoke: "Revoke",
  shareCreateLink: "Create link",
  shareNewLink: "New link",
  shareLinkCopied: "Link copied. It is shown only once.",
  shareLinkShown: "Copy this link now; it is shown only once.",
  shareOwnersOnly: "Only owners can change who has access.",
  shareLastOwner: "The workspace needs at least one owner.",
  shareFailed: "Not changed: {reason}",
  shareLoadFailed: "Access could not be loaded: {reason}",
  linkExpired: "This link has expired",
  dockToSide: "Dock to side",
  dockToBottom: "Dock to bottom",
  undock: "Undock",
  docked: "Docked",
  showInDock: "Show in dock",
  resizeDock: "Resize dock",
  assistant: "Assistant",
  assistantInput: "Ask the assistant",
  assistantAddContext: "Add context",
  assistantAddSelection: "Add selection",
  assistantContext: "Context",
  assistantScope: "Scope",
  assistantStage: "Stage",
  assistantChildren: "Children",
  assistantRemove: "Remove {name}",
  assistantLimit: "The message exceeds the card or file limit.",
  assistantOutside: "Choose a card in this assistant’s scope.",
  assistantNoCards: "No matching cards",
  assistantEdit: "Edit",
  assistantRetry: "Retry",
  assistantEditNote:
    "Resending replaces the last turn. Workspace changes remain until you undo them.",
  assistantCancelEdit: "Cancel edit",
  assistantAttach: "Attach",
  assistantUploading: "Uploading…",
  assistantUnsupported: "Unsupported file type or size.",
  assistantUploadFailed: "Upload failed.",
  assistantDictate: "Dictate",
  assistantRecord: "Record audio",
  assistantEndRecording: "Finish recording",
  assistantEndDictation: "Finish dictation",
  assistantVoiceError: "Microphone unavailable.",
  assistantFiles: "Files",
  assistantTooLong: "Shorten this message before sending.",
  assistantDropped: "Omitted to fit the context limit",
  assistantEmptySelection: "Select cards on the stage first.",
  assistantSend: "Send",
  assistantStop: "Stop",
  assistantEmpty: "Ask about the cards here, or ask for changes. Every change can be undone.",
  assistantUnavailable: "The assistant is not available in this workspace.",
  assistantLoading: "Connecting…",
  assistantYou: "You",
  assistantCallRunning: "running",
  assistantCallDone: "done",
  assistantCallFailed: "failed",
  assistantCallDeclined: "declined by user",
  assistantCallOutside: "outside scope",
  assistantUndo: "Undo",
  assistantUndone: "Undone",
  assistantBudget: "Stopped: the assistant reached the limit of {n} tool calls in one turn.",
  assistantStopped: "Stopped.",
  assistantDeclinedTurn: "Stopped: you declined a change.",
  assistantLength: "The answer was cut off.",
  assistantError: "The assistant failed: {message}",
  assistantBusy: "Another assistant is working. Try again when it is done.",
  assistantBulk: "{n} more changes",
  assistantBulkApproved: "You allowed {n} more changes.",
  assistantBulkDeclined: "You declined {n} more changes.",
  assistantOpenLink: "Open link",
  assistantThinking: "Thinking… {n}s",
  notifications: "Notifications",
  dismissNotice: "Dismiss",
  undo: "Undo",
  shortcutsTitle: "Keyboard shortcuts",
  shortcutGroups: { navigation: "Navigation", editing: "Editing", panels: "Panels" },
  shortcutLabels: {
    togglePanel: "Show or hide the navigation panel",
    switcher: "Jump to a card or run a command",
    clearSelection: "Clear the selection",
    closePanel: "Close the navigation panel overlay",
    zoomOut: "Zoom out one level",
    parent: "Go to the parent card",
    previousSibling: "Previous sibling card",
    nextSibling: "Next sibling card",
    back: "Back",
    forward: "Forward",
    undo: "Undo the last change on this device",
    redo: "Redo the change last undone",
    duplicate: "Duplicate the focused card",
    moveBefore: "Move the focused card before its sibling",
    moveAfter: "Move the focused card after its sibling",
    shortcuts: "Show keyboard shortcuts",
  },
  shortcutOpenCard: "Open the focused card",
  shortcutCardMenu: "Open the card menu",
  shortcutReorderPins: "Reorder pinned cards",
  keyNames: {
    escape: "Esc",
    ctrl: "Ctrl",
    alt: "Alt",
    shift: "Shift",
    enterSpace: "Enter / Space",
  },
  shortcutSingleKeys: "Single-key shortcuts (?)",
  shortcutCount: "{n} shortcuts",
  shortcutCountOne: "1 shortcut",
  shortcutMore: "+{n} more",
  debugTitle: "Debug",
  debugCount: "{n} debug modes",
  debugCountOne: "1 debug mode",
  debugAvailable: "{n} debug modes available",
  debugAvailableOne: "1 debug mode available",
  debugModes: {
    grid: {
      label: "Grid overlay",
      hint: "Outlines every tile grid: column tracks with their widths, gaps, row tracks and the width no column fills.",
    },
    spacing: {
      label: "Spacing overlay",
      hint: "Shades the margin, border, padding and content box of the stage, every tile grid and every tile, with the padding and margin in px.",
    },
  },
  debugCommands: "Commands",
  debugCommandsHint:
    "Runs a command of the command registry as you (caller ui), as the shell's own controls do. Changes are real and go to undo and the activity log.",
  debugCommand: "Command",
  debugArgs: "Arguments (JSON object)",
  debugRun: "Run",
  debugArgsNotObject: "The arguments are not a JSON object.",
  debugResultOk: "Result",
  debugResultError: "Error",
  approvalsTitle: "Tool approvals",
  approvalsEmpty: "No pre-approved tools.",
  approvalsGroupPolicy: "Host policy",
  approvalsGroupSession: "This session",
  approvalsGroupAlways: "Always",
  approvalsGroupEmpty: "None.",
  approvalsRevoke: "Revoke",
  permissionsHeading: "What assistants and apps may do",
  permissionsIntro:
    "Anything that changes your work asks you first, unless you allow it here. Every change they make can be undone.",
  permissionsShow: "Show",
  permissionsEveryone: "Everyone",
  permissionsChangesOnly: "Only actions that change things",
  permissionsAction: "Action",
  permissionsEffect: "What it does",
  permissionsCallers: {
    external: "Browser AI",
    assistant: "Built-in assistant",
    iframe: "Embedded apps",
    card: "Card add-ons",
  },
  permissionsCallerHints: {
    external:
      "AI tools in your browser that use this page, such as an assistant panel or extension",
    assistant: "The assistant inside this workspace",
    iframe: "Apps embedded in a card",
    card: "Small helpers built into cards",
  },
  permissionsKinds: {
    read: "Only looks",
    write: "Makes changes",
    destructive: "Can remove or overwrite",
  },
  permissionsStates: {
    hidden: "—",
    runs: "Allowed",
    asks: "Asks you",
    asksSometimes: "Sometimes asks you",
    asksEveryTime: "Always asks you",
    policy: "Allowed by the app",
    session: "Allowed this session",
    always: "Always allowed",
  },
  permissionsStateHints: {
    hidden: "Not available to this helper.",
    runs: "Runs without asking.",
    asks: "You're asked each time. You can allow it for now or for good.",
    asksSometimes:
      "Runs without asking, except in cases that need your OK, such as notifying everyone.",
    asksEveryTime: "Removes or overwrites things, so you're always asked first.",
    policy: "The app allows this by default.",
    session: "Allowed until you close or reload this tab.",
    always: "Allowed on this device until you change it.",
  },
  permissionsAllowSession: "Allow this session",
  permissionsAllowAlways: "Always allow",
  permissionsAskAgain: "Ask me again",
  permissionsGroups: {
    find: "Finding things",
    items: "Adding and organising items",
    trash: "Trash and archive",
    history: "History and undo",
    templates: "Templates",
    notices: "Reminders and notices",
    people: "People",
    navigation: "Moving around the workspace",
    transfer: "Import and export",
    workspaces: "Workspaces",
    other: "Other",
  },
  permissionsSummary: "{total} actions · asks you before {asked}",
  permissionsSummaryNone: "{total} actions",
  activityTitle: "Activity",
  activityEmpty: "No changes on this device yet.",
  activityCount: "{n} recent changes",
  activityCountOne: "1 recent change",
  activityActors: {
    user: "You",
    assistant: "Assistant",
    external: "External agent",
    app: "App",
    system: "System",
  },
  activityCardGone: "Deleted card",
  inboxButton: "Inbox",
  inboxUnread: "Inbox, {n} unread",
  inboxTitle: "Inbox",
  inboxEmpty: "No notifications.",
  inboxMore: "Show older",
  markRead: "Mark read",
  markAllRead: "Mark all read",
  removeNotification: "Remove",
  notificationSettingsMenu: "Notification settings…",
  notificationSettingsTitle: "Notification settings",
  channelsHeading: "Channels",
  channelsEmpty: "No channels yet.",
  channelKind: "Channel type",
  channelName: "Name",
  addChannel: "Add channel",
  connectChannel: "Connect {title}",
  testChannel: "Send test",
  testSent: "Test sent to {title}",
  removeChannel: "Remove",
  editChannel: "Edit",
  saveChannel: "Save",
  cancelEdit: "Cancel",
  channelEnabled: "Deliver to this channel",
  channelOff: "off",
  channelSaved: "{title} saved",
  secretKept: "Leave empty to keep",
  workspaceChannelsHeading: "Workspace channels",
  workspaceChannelsHint: "Notifications sent to the whole workspace also go to these channels.",
  workspaceChannelsEmpty: "No workspace channels yet.",
  channelInApp: "In app",
  channelWebPush: "Push",
  fieldRequired: "Required",
  fieldInvalid: "Check this value",
  preferencesHeading: "What reaches you where",
  notificationKinds: {
    "share.granted": "Shared with you",
    "link.redeemed": "Your link was opened",
    "sync.conflict": "Sync conflicts",
    "sync.rejected": "Changes not synced",
    "card.changed": "Watched cards changed",
    "card.deleted": "Watched cards deleted",
    "*": "Everything else",
  },
  digestLabel: "Batch other channels",
  digestOptions: { instant: "Right away", hourly: "Hourly digest", daily: "Daily digest" },
  quietHours: "Quiet hours",
  quietFrom: "From",
  quietTo: "To",
  quietZone: "Time zone",
  savePreferences: "Save preferences",
  preferencesSaved: "Preferences saved",
  pushHeading: "Push on this device",
  pushEnable: "Turn on push",
  pushDisable: "Turn off push",
  pushOn: "Push is on for this device.",
  pushDenied: "The browser blocked notifications for this site.",
  pushUnavailable: "Push needs the installed app.",
  settingsFailed: "That did not work: {message}",
  watch: "Watch",
  unwatch: "Stop watching",
  watchSubtree: "Watch subtree",
  watchSubtreeCommand: "Watch card and subtree",
  watchingHeading: "Watching",
  watchingEmpty: "You are not watching any cards.",
  watchingSubtree: "and subtree",
  watchingInaccessible: "No access",
  watchingCardGone: "A card not here",
  exportMarkdown: "Export as Markdown",
  templatesMenu: "Templates",
  newFromTemplate: "New from template ▸ {title}",
};

/**
 * Card mechanics the chrome shows (spec 05-shell §4.1): `numbers`, `cardIds` (Copy card ID, the
 * Settings UUID row) and `crumbTrail`, the breadcrumb's forward trail (decision 186), default
 * `true`; `cardIdLine`, the UUID line under the full-view title, and `openGlyph`, the decorative
 * `Maximize2` in the corner of a child icon cell and at the end of a preview row (decision 208),
 * `false`. `dragOpacity` (default
 * 0.7) is the opacity of the card being dragged, the browser's drag image, and `dragSourceOpacity`
 * (default 0.3) that of the tile left in place during the drag, each clamped to [0, 1]
 * (decision 191).
 */
export interface ShellChrome {
  readonly numbers?: boolean;
  readonly cardIds?: boolean;
  readonly cardIdLine?: boolean;
  readonly crumbTrail?: boolean;
  readonly openGlyph?: boolean;
  readonly dragOpacity?: number;
  readonly dragSourceOpacity?: number;
}

/** `ShellChrome.dragOpacity` when unset (decision 191). */
export const DRAG_OPACITY = 0.7;
/** `ShellChrome.dragSourceOpacity` when unset (decision 191). */
export const DRAG_SOURCE_OPACITY = 0.3;

/** `value` clamped to [0, 1]; `fallback` when it is not a finite number. */
function opacityOf(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

/**
 * The CSS custom properties the shell root carries for the drag opacities the developer set
 * (decision 191): `--chlorofil-drag-opacity` and `--chlorofil-drag-source-opacity`, clamped. An
 * unset option sets nothing, so the property inherits from the page's CSS, else the classes'
 * fallback (`DRAG_OPACITY`, `DRAG_SOURCE_OPACITY`) applies.
 */
export function dragStyleOf(chrome?: ShellChrome): Record<string, string> {
  const style: Record<string, string> = {};
  if (chrome?.dragOpacity !== undefined) {
    style["--chlorofil-drag-opacity"] = String(opacityOf(chrome.dragOpacity, DRAG_OPACITY));
  }
  if (chrome?.dragSourceOpacity !== undefined) {
    style["--chlorofil-drag-source-opacity"] = String(
      opacityOf(chrome.dragSourceOpacity, DRAG_SOURCE_OPACITY),
    );
  }
  return style;
}

/**
 * The dock (spec 05-shell §1.4, decision 239): `bottom` (default off) adds the bottom slot, a row
 * under the navigation panel and the stage with its own docked card, beside the side slot every
 * shell with a dock has.
 */
export interface ShellDock {
  readonly bottom?: boolean;
}

/** The developer's shell options (spec 09-architecture §5 `ShellOptions`). */
export interface ShellOptions {
  readonly layout?: Partial<LayoutOptions>;
  readonly chrome?: ShellChrome;
  readonly dock?: ShellDock;
  readonly strings?: Partial<ShellStrings>;
  /**
   * The motion scale (decision 207, shell-common/motion.ts): every shell motion's duration times
   * this (1.5 slower, 0.5 faster, 0 none, as reduced motion). Given, the mount's container
   * (`mountChlorofil`) or host (`<chlorofil-workspace>`) carries it as `--chlorofil-motion-scale`;
   * unset, the property inherits from the page's CSS, else 1.
   */
  readonly motionScale?: number;
  /**
   * Tile spans (decisions 211–214, core/tiles.ts): grid geometry, the largest span, packing, the
   * resize affordances, the Size presets, where spans apply, the narrow-grid clamp and where an
   * override is stored. Given geometry goes on the mount's container or host as
   * `--chlorofil-tile-column`, `-row` and `-gap`; unset, they inherit from the page's CSS.
   */
  readonly tiles?: TileOptions;
  /**
   * The BCP 47 locale (decision 221, e.g. "de-DE") dates, the calendar and plural blocks in
   * `strings` use; default the browser's. The wording itself is `strings`.
   */
  readonly locale?: string;
  /**
   * The app's constructable stylesheets for its card views (spec 09-architecture §5.4, decision
   * 278). The Web Components shell adopts them after its own sheet in every shadow root it draws:
   * each `<chlorofil-card>`'s and `<chlorofil-workspace>`'s, the same sheet objects in all.
   * The light-DOM shells (React, Vue, Svelte, Solid, Lit) need none and take none: the page's
   * CSS already reaches their card views.
   */
  readonly cardStyleSheets?: readonly CSSStyleSheet[];
  /**
   * Told of every failure the shell shows (spec 09-architecture §5): a card view that threw,
   * reported an error (`ctx.reportError`) or failed to load, and a boot that failed. No telemetry
   * is built in.
   */
  readonly onError?: ((error: unknown, info: ErrorInfo) => void) | undefined;
}

/** Chrome, wording and tiles with every default filled in; one object per shell mount. */
export interface ShellConfig {
  readonly chrome: Required<ShellChrome>;
  readonly dock: Required<ShellDock>;
  readonly strings: ShellStrings;
  readonly tiles: TileConfig;
  /** `ShellOptions.locale`, undefined = the browser's. */
  readonly locale: string | undefined;
  /** `ShellOptions.cardStyleSheets`, default none. */
  readonly cardStyleSheets: readonly CSSStyleSheet[];
}

export function shellConfigOf(
  chrome?: ShellChrome,
  strings?: Partial<ShellStrings>,
  tiles?: TileOptions,
  locale?: string,
  dock?: ShellDock,
  cardStyleSheets?: readonly CSSStyleSheet[],
): ShellConfig {
  const valid = typeof locale === "string" && locale.trim() !== "" ? locale : undefined;
  return {
    chrome: {
      numbers: chrome?.numbers ?? true,
      cardIds: chrome?.cardIds ?? true,
      cardIdLine: chrome?.cardIdLine ?? false,
      crumbTrail: chrome?.crumbTrail ?? true,
      openGlyph: chrome?.openGlyph ?? false,
      dragOpacity: opacityOf(chrome?.dragOpacity, DRAG_OPACITY),
      dragSourceOpacity: opacityOf(chrome?.dragSourceOpacity, DRAG_SOURCE_OPACITY),
    },
    dock: { bottom: dock?.bottom === true },
    strings: { ...DEFAULT_SHELL_STRINGS, ...strings },
    tiles: tileConfigOf(tiles),
    locale: valid,
    cardStyleSheets: cardStyleSheets ?? [],
  };
}

/** The app host's wording (core `AppHostWords`, spec 02-card-types §5) from the shell's. */
export function appHostWords(strings: ShellStrings): AppHostWords {
  return {
    reload: strings.appReload,
    notResponding: strings.appNotResponding,
    noApp: strings.appNone,
    openLink: strings.appOpenLink,
  };
}

/**
 * The locale the shells format and pluralise in (`ShellOptions.locale`); undefined = the browser's.
 */
let pageLocale: string | undefined;

/** Plural rules of the page locale, made on first use and again when the locale changes. */
let pluralRules: Intl.PluralRules | undefined;

/**
 * Sets the locale dates, the calendar and plural blocks use (`ShellOptions.locale`, decision 221):
 * a mount calls it with its config's `locale`; the latest mount's wins on a page. Drops the cached
 * formatters when it changes.
 */
export function setShellLocale(locale: string | undefined): void {
  if (locale === pageLocale) return;
  pageLocale = locale;
  pluralRules = undefined;
  mediumDate = undefined;
  shortDateTime = undefined;
  shortWhenFormats = undefined;
}

/** The locale the shells format in: `ShellOptions.locale`, else undefined (the browser's). */
export function shellLocale(): string | undefined {
  return pageLocale;
}

/** The plural category of `n` in the shell locale (`Intl.PluralRules`). */
function pluralOf(n: number): Intl.LDMLPluralRule {
  pluralRules ??= new Intl.PluralRules(pageLocale);
  return pluralRules.select(n);
}

/**
 * The plural blocks of `template` resolved (decision 221, an ICU-style subset):
 * `{n, plural, =0 {none} one {# card} few {# karty} other {# cards}}` takes the exact `=N` branch,
 * else the shell locale's category for `values.n`, else `other`; `#` is the number.
 */
function resolvePlurals(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  const head = /\{(\w+),\s*plural,/g;
  let out = "";
  let from = 0;
  for (let m = head.exec(template); m; m = head.exec(template)) {
    let depth = 1;
    let end = head.lastIndex;
    while (end < template.length && depth > 0) {
      if (template[end] === "{") depth += 1;
      else if (template[end] === "}") depth -= 1;
      end += 1;
    }
    const raw = values[m[1] ?? ""];
    const n = typeof raw === "number" ? raw : Number(raw);
    const branches = new Map<string, string>();
    const branch = /(=\d+|zero|one|two|few|many|other)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
    const body = template.slice(head.lastIndex, end - 1);
    for (let b = branch.exec(body); b; b = branch.exec(body)) branches.set(b[1] ?? "", b[2] ?? "");
    const chosen =
      branches.get(`=${String(n)}`) ?? branches.get(pluralOf(n)) ?? branches.get("other") ?? "";
    out += template.slice(from, m.index) + chosen.replace(/#/g, String(raw));
    from = end;
    head.lastIndex = end;
  }
  return out + template.slice(from);
}

/**
 * `template` with its plural blocks resolved (`{n, plural, one {…} other {…}}`, decision 221) and
 * `{key}` replaced by `values[key]`.
 */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  const expanded = template.includes("plural,") ? resolvePlurals(template, values) : template;
  return expanded.replace(/\{(\w+)\}/g, (all, key: string) =>
    key in values ? String(values[key]) : all,
  );
}

/**
 * The top bar's Jump button's and the switcher's name: the placeholder without its ellipsis. The
 * panel's Jump button has none: its name is its text (`jumpShort`, spec 05-shell §2.3).
 */
export function jumpLabel(strings: ShellStrings): string {
  return strings.jumpPlaceholder.replace(/(…|\.\.\.)$/, "");
}

/**
 * A refusal in the app's words: the type's own text (`byType`) as is, else `strings.refusals`
 * for its code, else the default `reason`.
 */
export function refusalText(strings: ShellStrings, refusal: Refusal): string {
  if (refusal.byType) return refusal.reason;
  return strings.refusals[refusal.code]?.(refusal.params) ?? refusal.reason;
}

/** The text of a tool's error result in the app's words (`refusalText`), else its text. */
export function resultText(strings: ShellStrings, result: ToolResult): string | undefined {
  const refusal = refusalOfResult(result);
  return refusal ? refusalText(strings, refusal) : result.content[0]?.text;
}

/** A card type's name in the app's words: `strings.typeNames[def.type]`, else its `label`. */
export function typeLabel(
  strings: ShellStrings,
  def: { readonly type: string; readonly label: string },
): string {
  return strings.typeNames[def.type] ?? def.label;
}

/**
 * The name of card type `type` in the app's words (`typeLabel`), else `type` when not registered.
 */
export function typeNameOf(strings: ShellStrings, type: string): string {
  const def = getCardType(type);
  return def ? typeLabel(strings, def) : type;
}

/**
 * `n` worded by `many` when it holds a plural block (decision 221: every form of the locale in one
 * template), else by `one` when it is 1 and `many` with `{n}` filled in otherwise.
 */
export function counted(n: number, one: string, many: string): string {
  if (many.includes("plural,")) return fill(many, { n });
  return n === 1 ? one : fill(many, { n });
}

/** The medium-style local date formatter, made on first use: one per page, not one per row. */
let mediumDate: Intl.DateTimeFormat | undefined;

/** A local date in the medium style (spec 05-shell §1.2 `{date}`); "" for an invalid ISO time. */
export function localDate(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  mediumDate ??= new Intl.DateTimeFormat(pageLocale, { dateStyle: "medium" });
  return mediumDate.format(time);
}

/** The short local date-and-time formatter, made on first use. */
let shortDateTime: Intl.DateTimeFormat | undefined;

/**
 * A local date and time in the short style (the activity card); "" for an invalid or unset
 * (epoch) ISO time.
 */
export function localDateTime(iso: string): string {
  const time = Date.parse(iso);
  if (!(time > 0)) return "";
  shortDateTime ??= new Intl.DateTimeFormat(pageLocale, { dateStyle: "short", timeStyle: "short" });
  return shortDateTime.format(time);
}

/** The short local formatters of `shortWhen`, made on first use. */
let shortWhenFormats:
  | {
      readonly time: Intl.DateTimeFormat;
      readonly day: Intl.DateTimeFormat;
      readonly date: Intl.DateTimeFormat;
    }
  | undefined;

/**
 * A last-change stamp in a table preview's cell (decision 189): the local time on `now`'s day, the
 * month and day in its year, else the short date; "" for an invalid or unset (epoch) ISO time.
 */
export function shortWhen(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  if (!(time > 0)) return "";
  shortWhenFormats ??= {
    time: new Intl.DateTimeFormat(pageLocale, { timeStyle: "short" }),
    day: new Intl.DateTimeFormat(pageLocale, { month: "short", day: "numeric" }),
    date: new Intl.DateTimeFormat(pageLocale, { dateStyle: "short" }),
  };
  const at = new Date(time);
  const today = new Date(now);
  if (at.getFullYear() !== today.getFullYear()) return shortWhenFormats.date.format(at);
  if (at.toDateString() !== today.toDateString()) return shortWhenFormats.day.format(at);
  return shortWhenFormats.time.format(at);
}

/**
 * The link-cards sentence of a delete dialog (spec 05-shell §4.6): `deleteLinks` / `deleteLinksOne`
 * with a leading space, or "" without links.
 */
export function linksSentence(strings: ShellStrings, links: number): string {
  return links > 0 ? ` ${counted(links, strings.deleteLinksOne, strings.deleteLinks)}` : "";
}

/**
 * The permanent-delete dialog's text (spec 05-shell §4.6): `title` with `count` cards inside it,
 * then the link-cards sentence; no undo hint.
 */
export function deletePermanentlyMessage(
  strings: ShellStrings,
  { title, count, links }: { title: string; count: number; links: number },
): string {
  const body =
    count === 0
      ? strings.deletePermanentlyBodyLeaf
      : count === 1
        ? strings.deletePermanentlyBodyOne
        : strings.deletePermanentlyBody;
  return `${fill(body, { title, n: count })}${linksSentence(strings, links)}`;
}

/** A confirmation dialog's wording: its title, text and confirm button label. */
export interface ConfirmWording {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
}

/**
 * The Empty trash dialog's wording (spec 05-shell §4.6) for `n` items: its text, then the
 * link-cards sentence for `links` link cards left pointing to nothing.
 */
export function emptyTrashConfirm(strings: ShellStrings, n: number, links: number): ConfirmWording {
  return {
    title: strings.emptyTrashTitle,
    message: `${counted(n, strings.emptyTrashBodyOne, strings.emptyTrashBody)}${linksSentence(strings, links)}`,
    confirmLabel: strings.emptyTrash,
  };
}

/** Whether `node` shows its outline number (`chrome.numbers`, the type's `display.number`). */
export function numberShown(config: ShellConfig, node: CardNode): boolean {
  return config.chrome.numbers && showsNumber(node.type);
}

/** `number`, or "" where `node` hides it (`numberShown`). */
export function shownNumber(config: ShellConfig, node: CardNode, number: string): string {
  return numberShown(config, node) ? number : "";
}

/** Whether `node`'s UUID and Copy card ID show (`chrome.cardIds`, the type's `display.cardId`). */
export function showsCardId(config: ShellConfig, node: CardNode): boolean {
  return config.chrome.cardIds && getCardType(node.type)?.display?.cardId !== false;
}

/** An icon caption's tooltip: number and title (the caption draws the title only, decision 181). */
export function iconTooltip(number: string, title: string): string {
  return number ? `${number} ${title}` : title;
}

/**
 * Whether the full view shows `node`'s UUID line under its title (`chrome.cardIdLine` and
 * `showsCardId`).
 */
export function showsCardIdLine(config: ShellConfig, node: CardNode): boolean {
  return config.chrome.cardIdLine && showsCardId(config, node);
}

/**
 * Plus's label (spec 05-shell §4.2): `addType` with the label of the card type's
 * `defaultChildType`, lower case, or `addCard` when that is `container` (also the default) or not
 * registered.
 */
export function addLabel(strings: ShellStrings, node: CardNode): string {
  const childType = childTypeOf(getCardType(node.type));
  const child = childType === DEFAULT_CARD_TYPE ? undefined : getCardType(childType);
  return child
    ? fill(strings.addType, { type: typeLabel(strings, child).toLowerCase() })
    : strings.addCard;
}

/**
 * The sync indicator's text (spec 06-persistence-sync §1.1): "Saved", "Syncing…", "Offline — N
 * changes pending", "N conflicts", or "Not saved" for `error`.
 */
export function syncStatusText(strings: ShellStrings, status: SyncStatus): string {
  switch (status.state) {
    case "saved":
      return strings.saved;
    case "syncing":
      return strings.syncing;
    case "offline":
      return status.pending === 0
        ? strings.offline
        : counted(status.pending, strings.offlinePendingOne, strings.offlinePending);
    case "conflict":
      return counted(status.conflicts.length, strings.conflictsOne, strings.conflicts);
    case "error":
      return strings.notSaved;
  }
}

/**
 * What the storage banner shows: the save failure (spec 06-persistence-sync §1.1), a failed device
 * cache write (decision 268) or the size warning (spec 05-shell §10).
 */
export interface StorageBanner {
  readonly kind: "error" | "cache" | "size";
  readonly text: string;
  /** Sign in after a 401 (spec 06-persistence-sync §8); only with `error`. */
  readonly loginUrl?: string;
}

/**
 * The storage banner (spec 06-persistence-sync §1.1, 05-shell §10): the save failure while the
 * status is `error` (the backend's Problem title when there is one), else `cacheFailed` while the
 * status says the device cache could not be written (decision 268), else the size warning while
 * the persisted state is over 4MB, else null. One banner at a time, in that order.
 */
export function storageBanner(
  strings: ShellStrings,
  status: SyncStatus,
  oversize: boolean,
): StorageBanner | null {
  if (status.state === "error") {
    const text = status.message ?? strings.saveError;
    return status.loginUrl
      ? { kind: "error", text, loginUrl: status.loginUrl }
      : { kind: "error", text };
  }
  if (status.cacheFailed) return { kind: "cache", text: strings.cacheFailed };
  return oversize ? { kind: "size", text: strings.sizeWarning } : null;
}

/**
 * The notice for local edits a delete elsewhere overrode (spec 06-persistence-sync §7), or null
 * when none.
 */
export function syncDroppedText(strings: ShellStrings, status: SyncStatus): string | null {
  const dropped = status.dropped ?? [];
  const first = dropped[0];
  if (!first) return null;
  return counted(
    dropped.length,
    fill(strings.syncDroppedOne, { title: first.title }),
    strings.syncDropped,
  );
}

/** The notice for mutations the server refused (spec 06-persistence-sync §7), or null when none. */
export function syncRejectedText(strings: ShellStrings, status: SyncStatus): string | null {
  const rejected = status.rejected ?? [];
  const first = rejected[0];
  if (!first) return null;
  if (rejected.length > 1) return fill(strings.syncRejectedMany, { n: rejected.length });
  const template =
    first.code === "move-cycle"
      ? strings.syncRejectedCycle
      : first.code === "parent-not-found" || first.code === "not-found"
        ? strings.syncRejectedDeleted
        : strings.syncRejected;
  return fill(template, { title: first.title, reason: first.message });
}
