/**
 * The shell options an app sets (spec 05-shell §1.2): which card mechanics the chrome shows, and
 * its wording.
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

/** Key-cap names the shortcut list words. Apple platforms show ⌘ ⌥ ⇧ for the modifiers instead. */
export type KeyName = "escape" | "ctrl" | "alt" | "shift" | "enterSpace";

/**
 * The shell's user-visible wording. `{title}` and `{n}` are filled in where the text names a card
 * or a count. The switcher's dialog name and the Jump buttons are `jumpPlaceholder` without its
 * ellipsis.
 */
export interface ShellStrings {
  /** Plus when the default child type is `container`; else `addType`. */
  readonly addCard: string;
  readonly cardActions: string;
  readonly cardToolbar: string;
  readonly jumpPlaceholder: string;
  readonly searchHint: string;
  /**
   * The quick switcher's commands (spec 05-shell §7). In the field messages, `{label}` is the field
   * and `{problem}` the schema's message.
   */
  readonly noCommandsMatch: string;
  readonly commandsSection: string;
  readonly contentSection: string;
  readonly switcherCurrent: string;
  /**
   * A card row's accessible name: `{title}` in its parent `{path}`, and the current card's; then
   * the rows' live count.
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
  /** The panel section and its tree; `cardsSection` also names the switcher's list. */
  readonly cardsSection: string;
  readonly cardsIn: string;
  readonly cardPath: string;
  readonly deleteTitle: string;
  /** `{n}` cards inside; `deleteBodyLeaf` with none. */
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
   * Card type names in the app's words, by type name (`{ note: "Memo", trash: "Bin" }`), used
   * wherever the shell shows a type's label. A type left out keeps its definition's `label`.
   */
  readonly typeNames: Readonly<Partial<Record<string, string>>>;
  readonly workspaceEmpty: string;
  readonly containerEmpty: string;
  /**
   * The Settings dialog's fixed rows (spec 05-shell §4.4): `{type}` a type not registered,
   * `{direct}` and `{all}` child counts.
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
  /** The fallback for a card whose `{type}` is not registered (spec 02-card-types §2.1). */
  readonly unknownTypeTitle: string;
  readonly unknownTypeBody: string;
  /** The fallback for a card whose data does not fit its type; `{type}` is the type's label. */
  readonly invalidDataTitle: string;
  readonly invalidDataBody: string;
  readonly resetDataTitle: string;
  readonly dismissSuggestions: string;
  /** Layout names in the workspace menu and the palette ("Layout: Cards"). */
  readonly layoutCards: string;
  readonly layoutClassic: string;
  /** The card menu (spec 05-shell §3): its name (`{title}` the card) and items. */
  readonly cardMenuOf: string;
  readonly rename: string;
  readonly pinToPanel: string;
  readonly unpinFromPanel: string;
  /**
   * The card menu's Size submenu (spec 05-shell §3.1): its item, its name, a preset's span line and
   * the reset item. The preset labels are the mount option `tiles.presets`.
   */
  readonly tileSize: string;
  readonly tileSizeOf: string;
  readonly tileSpanLine: string;
  readonly tileSizeReset: string;
  /**
   * The Size item's second line with `tiles.breakpoints`: the edit lands on the current width only.
   */
  readonly tileSizeForWidth: string;
  /** The Size submenu's shape items. */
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
  readonly archive: string;
  readonly history: string;
  /**
   * A container's empty-state actions besides `addCard` and `linkExisting`; `importWorkspace` on
   * the root only.
   */
  readonly addNote: string;
  readonly importWorkspace: string;
  /**
   * The card picker's titles per mode (spec 05-shell §4.5); `{title}` is the card moved or copied.
   */
  readonly moveTitle: string;
  readonly copyTitle: string;
  readonly linkPickerTitle: string;
  readonly pickerMode: string;
  readonly pickerMove: string;
  readonly pickerCopy: string;
  /** The picker's list, a row's "<title> in <parent>" connector, and its filter field. */
  readonly pickerList: string;
  readonly pickerRowIn: string;
  readonly pickerFilter: string;
  /** Plus's entry for the link type, which opens the picker. */
  readonly linkExisting: string;
  readonly cancel: string;
  /** `ctx.confirm`'s default confirm label and `ctx.pick`'s default name (spec 03-views §1.7). */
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
  /** A link whose target the user holds no grant on. */
  readonly linkNoAccess: string;
  readonly openTarget: string;
  /**
   * Query view cards (spec 04-facts-query §3): `{title}` where they read, `{n}` matches or cards
   * cut off, and the filter editor (`{filter}` the filter to remove).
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
  /** The saved view's sort, group and column editors (spec 04-facts-query §5). */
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
   * The layout picker and the layouts (spec 03-views §3): `layoutNone` is the lane of items without
   * a lane value, `layoutUndated` counts the items without a date, `layoutEditCell` names a cell's
   * editor.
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
   * The layout picker's controls: source groups, field names, "Custom…" with its text input
   * (`{setting}`), and the drop action's empty choice.
   */
  readonly layoutSourceGroups: Readonly<Record<"fact" | "meta" | "field", string>>;
  readonly layoutMetaNames: Readonly<Record<MetaField, string>>;
  readonly layoutCustom: string;
  readonly layoutCustomOf: string;
  readonly layoutNoDropAction: string;
  /** The layout picker's grid settings; "Default" applies the mount option `tiles`. */
  readonly layoutGridSettings: Readonly<Record<GridSetting, string>>;
  readonly layoutGridDefault: string;
  /** The `tabs` layout's close setting. */
  readonly layoutTabsClose: string;
  readonly layoutTabsCloseValues: Readonly<Record<TabClose, string>>;
  /** The `tabs` layout's new card button setting. */
  readonly layoutTabsNewTab: string;
  readonly layoutTabsNewTabValues: { readonly shown: string; readonly hidden: string };
  readonly layoutGridValues: {
    readonly fit: Readonly<Record<TileFit, string>>;
    readonly packing: Readonly<Record<TilePacking, string>>;
    readonly spans: Readonly<Record<"on" | "off", string>>;
  };
  /**
   * The grid's number fields, and the problems of a value out of range; then the column and lane
   * editors (`{name}` a column or lane, `{n}` a lane's position), with `layoutLaneTaken` for a lane
   * named twice.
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
   * Selection and bulk actions (spec 05-shell §4.10); `trashedMany` and `movedMany` are for the
   * live region.
   */
  readonly selectedCount: string;
  readonly bulkActions: string;
  readonly bulkMenuOf: string;
  readonly clearSelection: string;
  readonly moveManyTitle: string;
  readonly copyManyTitle: string;
  readonly trashedMany: string;
  readonly movedMany: string;
  /** The runtime fields form (spec 03-views §3.4). */
  readonly fieldsHeading: string;
  readonly fieldsSave: string;
  /** Live region: `{title}` moved into `{parent}`; `{n}` cards copied. */
  readonly moved: string;
  readonly copied: string;
  readonly copiedOne: string;
  /** Delete dialog: `{n}` link cards left pointing to nothing. */
  readonly deleteLinks: string;
  readonly deleteLinksOne: string;
  /** Export and import (spec 06-persistence-sync §3): the workspace menu's group and items. */
  readonly dataGroup: string;
  readonly exportLabel: string;
  readonly importLabel: string;
  /** The classic top-bar Import button and its tooltip. */
  readonly importLabelShort: string;
  /** Import confirmation: `{n}` cards now, `{m}` in the file. */
  readonly importTitle: string;
  readonly importBody: string;
  readonly importConfirm: string;
  /**
   * Import refused: the title, which the first validation error follows, and the text for a file
   * that is not JSON.
   */
  readonly importFailed: string;
  readonly importNotJson: string;
  /** Toolbar and icon tiles; `linkCopied` is Share's short-lived "copied" state. */
  readonly open: string;
  readonly zoomOut: string;
  readonly share: string;
  readonly linkCopied: string;
  /** Plus for a default child type other than `container`: `{type}` is its label, lower case. */
  readonly addType: string;
  /** The last icon cell of a thumbnail with more children than fit. */
  readonly moreCards: string;
  /**
   * A container's tile preview: the Settings label, the previews' names and the table preview's
   * column headers.
   */
  readonly previewLabel: string;
  readonly previewNames: Readonly<Record<ChildPreview, string>>;
  readonly previewTitle: string;
  readonly previewType: string;
  readonly previewChanged: string;
  /** A tile's count of cards inside: its tooltip and accessible text. */
  readonly childCountOne: string;
  readonly childCount: string;
  /** Live region (spec 05-shell §6.1), from here to `unpinned`. */
  readonly opened: string;
  readonly undid: string;
  readonly cannotUndo: string;
  /** `{title}` is the title of the tool applied again. */
  readonly redid: string;
  readonly cannotRedo: string;
  readonly deleted: string;
  readonly pinned: string;
  readonly unpinned: string;
  /** Live region: an assistant write, `{tool}` its tool's title, `{target}` the card's. */
  readonly assistantCalled: string;
  /** The delete dialog's last sentence and its button. */
  readonly undoHint: string;
  readonly deleteConfirm: string;
  /**
   * The confirmation dialog of a tool call (spec 07-commands §4): `confirmTitle`'s `{title}` is the
   * tool's, `{who}` is one of `confirmCallers`, `{card}` the target's number and title, `{url}` a
   * link to open.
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
  /** The share fallback dialog's title. */
  readonly copyLinkTitle: string;
  /** The workspace menu's name (spec 05-shell §1.2), and its form in the panel header. */
  readonly workspaceMenu: string;
  readonly workspaceMenuOf: string;
  /**
   * More than one workspace: the menu group, the Manage workspaces dialog, the switch's
   * announcement, an unknown `#/w/<ws>` and the import's two choices.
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
  /** The palette's tenant switch, with more than one tenant. */
  readonly switchToTenant: string;
  readonly newWorkspacePlaceholder: string;
  readonly newWorkspaceRootType: string;
  readonly addWorkspace: string;
  readonly activeWorkspaceBadge: string;
  readonly workspacePending: string;
  readonly importIntoNew: string;
  readonly importIntoCurrent: string;
  /**
   * Tenants and members: the workspace menu's group (`{name}` the account), the tenant picker,
   * Manage workspaces' tabs, the Members tab with its refusals, the tenant roles, and a tenant
   * without workspaces.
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
  readonly resizePanel: string;
  /** A tile's resize handle (spec 05-shell §1.6): its name and its value. */
  readonly resizeTile: string;
  readonly tileSpanText: string;
  /** A canvas tile's move handle (spec 05-shell §1.7): its name and its position (1-based). */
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
  readonly suggestedActions: string;
  /** The Invalid data fallback's raw JSON and its reset; `{type}` is the type's label. */
  readonly storedData: string;
  readonly resetData: string;
  readonly resetDataBody: string;
  readonly reset: string;
  /** Save status: the indicator and the banner. */
  readonly saved: string;
  readonly notSaved: string;
  readonly saveError: string;
  /** The banner while the serialised workspace is over 4MB (local storage only). */
  readonly sizeWarning: string;
  /**
   * The banner while a backend's device cache could not be written: unsynced edits may not survive
   * a reload.
   */
  readonly cacheFailed: string;
  /**
   * Sync status with a backend (spec 06-persistence-sync §7): the indicator's states, the conflict
   * dialog, and the sign-in link of a 401.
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
  /** Local edits a delete on another device overrode. */
  readonly syncDroppedOne: string;
  readonly syncDropped: string;
  /**
   * Changes the server refused: a move that would make a cycle, a deleted card or parent, any other
   * problem (`{reason}` its title), and `{n}` of them.
   */
  readonly syncRejectedCycle: string;
  readonly syncRejectedDeleted: string;
  readonly syncRejected: string;
  readonly syncRejectedMany: string;
  /** A failed load at boot, and its retry. */
  readonly bootFailed: string;
  readonly tryAgain: string;
  /** Note views. */
  readonly noteText: string;
  readonly notePlaceholder: string;
  readonly noteEmpty: string;
  /** The declarative UI card (flag `assistant.a2ui`) without components. */
  readonly a2uiEmpty: string;
  /** File views: `fileUnavailable` while the backend stores no files; `{name}` is the file name. */
  readonly fileDownload: string;
  readonly fileReplace: string;
  readonly fileUpload: string;
  readonly fileNone: string;
  readonly fileUnavailable: string;
  readonly fileUploading: string;
  readonly filePreview: string;
  /** The trash (spec 05-shell §4.6): `{n}` a count, `{date}` a local date, `{path}` a home path. */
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
   * The delete button of a trash or archive row, short enough for the dock beside Restore. The
   * confirmation keeps `deletePermanentlyTitle`.
   */
  readonly binDelete: string;
  readonly emptyTrash: string;
  /** The trash's own list of its items, the first choice of its layout picker. */
  readonly trashLayoutItems: string;
  /**
   * Column headers of a bin's table layout: where Restore puts the item, when it entered the bin
   * (`binArchivedColumn` in an archive), and its removal date.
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
   * Archives (spec 05-shell §4.7): the badge, the list's heading and empty text, an item's age, and
   * the live region after an archive.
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
   * The History dialog (spec 07-commands §7.3): its title, the switch for the cards inside, an
   * entry's Restore and the notice after it, and the changed fields' names.
   */
  readonly historyTitle: string;
  readonly historySubtree: string;
  readonly historyEmpty: string;
  readonly historyRestore: string;
  readonly historyRestored: string;
  readonly historyFields: Readonly<Record<string, string>>;
  readonly dropToTrash: string;
  /** The permanent delete and Empty trash dialogs, without an undo hint. */
  readonly deletePermanentlyTitle: string;
  readonly deletePermanentlyBody: string;
  readonly deletePermanentlyBodyOne: string;
  readonly deletePermanentlyBodyLeaf: string;
  readonly emptyTrashTitle: string;
  readonly emptyTrashBody: string;
  readonly emptyTrashBodyOne: string;
  /**
   * Live region, from here to `purgedOne`; `onDeleteFailed` is for a type's `onDelete` that failed.
   */
  readonly trashed: string;
  readonly restored: string;
  readonly deletedPermanently: string;
  readonly emptied: string;
  readonly purged: string;
  readonly purgedOne: string;
  readonly onDeleteFailed: string;
  /**
   * App cards (spec 02-card-types §5): the "Add app…" field, the source form in Settings, and the
   * app host's wording (`appHostWords`).
   */
  readonly appAdd: string;
  readonly appAddButton: string;
  readonly appAddHint: string;
  /** The app URL input's placeholder. */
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
   * Refusals by code, worded from their params; a code left out shows the default English reason. A
   * card type's own `messages` take precedence.
   */
  readonly refusals: RefusalStrings;
  /**
   * The Share dialog (spec 06-persistence-sync §9.3): `shareTitle`'s `{title}` is the card,
   * `shareInherited`'s the ancestor that holds the grant, `{name}` a person, `{date}` a local date,
   * `{reason}` a problem's title. `linkExpired` is the notice of an expired `#/s/<token>` link.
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
   * The dock (spec 05-shell §1.4): the card menu's items, the docked card's placeholder tile (its
   * badge and the button that moves focus into the dock), and the resize handle. Why a card cannot
   * be docked is `refusals.notDockable`.
   */
  readonly dockToSide: string;
  /** The card menu's item for the bottom slot, in a shell that has one. */
  readonly dockToBottom: string;
  readonly undock: string;
  readonly docked: string;
  /** In place of the tiles when `dock.placeholder` is off and every card in there is docked. */
  readonly allDocked: string;
  readonly showInDock: string;
  readonly resizeDock: string;
  /**
   * The assistant (spec 08-assistant): `assistantBudget`'s `{n}` is the call limit,
   * `assistantBulk`'s the changes left, `assistantThinking`'s the seconds waited, `{message}` the
   * provider's error; `assistantBusy` shows while another assistant card's turn runs.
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
   * Notices (spec 05-shell §5): the toast stack's name, a toast's dismiss button, and the Undo it
   * offers after a trash, move or copy.
   */
  readonly notifications: string;
  readonly dismissNotice: string;
  readonly undo: string;
  /**
   * The shortcuts card (spec 05-shell §6.2): a label per key binding, the shell's own chords, the
   * key-cap names off Apple platforms, and the single-key shortcuts checkbox.
   */
  readonly shortcutsTitle: string;
  readonly shortcutGroups: Readonly<Record<ShortcutGroup, string>>;
  readonly shortcutLabels: Readonly<Record<ShortcutName, string>>;
  readonly shortcutOpenCard: string;
  readonly shortcutCardMenu: string;
  readonly shortcutReorderPins: string;
  readonly keyNames: Readonly<Record<KeyName, string>>;
  readonly shortcutSingleKeys: string;
  /** The shortcuts card's tile: its count, and the `{n}` shortcuts it leaves out. */
  readonly shortcutCount: string;
  readonly shortcutCountOne: string;
  readonly shortcutMore: string;
  /**
   * The debug card: the count of modes that are on, the tile's count of modes the device offers, a
   * label and hint per mode, and the command runner.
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
  /** The tool approvals card. */
  readonly approvalsTitle: string;
  readonly approvalsEmpty: string;
  readonly approvalsGroupPolicy: string;
  readonly approvalsGroupSession: string;
  readonly approvalsGroupAlways: string;
  readonly approvalsGroupEmpty: string;
  readonly approvalsRevoke: string;
  /**
   * The approvals card's permission table (spec 07-commands §4.3), worded for the user:
   * `permissionsKinds` says what a tool does; `{asked}` of `{total}` tools ask first.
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
  /** The activity card (spec 05-shell §5.2); `activityActors` names who made a change. */
  readonly activityTitle: string;
  readonly activityEmpty: string;
  readonly activityCount: string;
  readonly activityCountOne: string;
  readonly activityActors: Readonly<Record<ActorKind, string>>;
  /** A card that a backend activity entry names and that is no longer here. */
  readonly activityCardGone: string;
  /**
   * Notifications: the bell and its inbox, then the Notifications settings: the user's channels
   * (`secretKept` is the placeholder of a secret field, empty = unchanged), the workspace's
   * channels for its owners, the preferences (rows `notificationKinds` by kind, `*` = every other
   * kind), the digest, quiet hours, and push on this device.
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
   * Card watches: the card menu's and the palette's items, and the settings' "Watching" list
   * (`watchingInaccessible`: a card the user can no longer read; `watchingCardGone`: the title of a
   * card not here).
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
  /** The export item, and the workspace menu's "Templates". */
  readonly exportMarkdown: string;
  readonly templatesMenu: string;
  /** Plus and the palette: a template, `{title}` its title. */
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
  allDocked: "All cards here are docked.",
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
 * Card mechanics the chrome shows (spec 05-shell §4.1). Default `true`: `numbers`, `cardIds` (Copy
 * card ID and the Settings UUID row), `crumbTrail` (the breadcrumb's forward trail) and `recent`
 * (the navigation panel's Recent section, decision 325). Default
 * `false`: `cardIdLine` (the UUID line under the full-view title) and `openGlyph` (a decorative
 * icon in child icon cells and preview rows). `dragOpacity` (default 0.7) is the opacity of the
 * drag image and `dragSourceOpacity` (default 0.3) that of the tile left in place, each clamped to
 * [0, 1].
 */
export interface ShellChrome {
  readonly numbers?: boolean;
  readonly cardIds?: boolean;
  readonly cardIdLine?: boolean;
  readonly crumbTrail?: boolean;
  readonly recent?: boolean;
  readonly openGlyph?: boolean;
  readonly dragOpacity?: number;
  readonly dragSourceOpacity?: number;
}

export const DRAG_OPACITY = 0.7;
const DRAG_SOURCE_OPACITY = 0.3;

/** `value` clamped to [0, 1]; `fallback` when it is not a finite number. */
function opacityOf(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

/**
 * The CSS properties the shell root carries for the drag opacities the app set. An unset one sets
 * nothing, so the property inherits from the page's CSS, else the classes' fallback applies.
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
 * The dock (spec 05-shell §1.4): `bottom` (default off) adds a slot under the panel and the stage
 * with its own docked card, beside the side slot. `placeholder: false` (default true) leaves a
 * docked card out of its parent's grid or canvas instead of drawing its "Docked" tile there.
 */
export interface ShellDock {
  readonly bottom?: boolean;
  readonly placeholder?: boolean;
}

/**
 * Moving whole workspaces in and out (decision 325): `import: false` leaves Import out of the shell
 * and refuses `workspace.import` to every caller; `export: false` the same for Export and Export as
 * Markdown. Default true each.
 */
export interface ShellTransfer {
  readonly import?: boolean;
  readonly export?: boolean;
}

/** The developer's shell options (spec 09-architecture §5). */
export interface ShellOptions {
  readonly layout?: Partial<LayoutOptions>;
  readonly chrome?: ShellChrome;
  readonly dock?: ShellDock;
  readonly transfer?: ShellTransfer;
  readonly strings?: Partial<ShellStrings>;
  /**
   * Every shell motion's duration times this: 1.5 slower, 0.5 faster, 0 none. Given, the mount's
   * container or host carries it as `--chlorofil-motion-scale`; unset, the property inherits from
   * the page's CSS, else 1.
   */
  readonly motionScale?: number;
  /**
   * Tile grids (core/tiles.ts): geometry, the largest span, packing, the resize controls, the Size
   * presets, and where an override is stored. Given geometry goes on the mount's container or host
   * as `--chlorofil-tile-column`, `-row` and `-gap`; unset, they inherit from the page's CSS.
   */
  readonly tiles?: TileOptions;
  /**
   * The BCP 47 locale (e.g. "de-DE") that dates, the calendar and plural blocks in `strings` use;
   * default the browser's. The wording itself is `strings`.
   */
  readonly locale?: string;
  /**
   * The app's constructable stylesheets for its card views (spec 09-architecture §5.4). The Web
   * Components shell adopts them after its own sheet in every shadow root it draws. The light-DOM
   * shells (React, Vue, Svelte, Solid, Lit) ignore them: the page's CSS already reaches their card
   * views.
   */
  readonly cardStyleSheets?: readonly CSSStyleSheet[];
  /**
   * Told of every failure the shell shows: a card view that threw, reported an error
   * (`ctx.reportError`) or failed to load, and a boot that failed. No telemetry is built in.
   */
  readonly onError?: ((error: unknown, info: ErrorInfo) => void) | undefined;
}

/** The shell options with every default filled in; one object per shell mount. */
export interface ShellConfig {
  readonly chrome: Required<ShellChrome>;
  readonly dock: Required<ShellDock>;
  readonly transfer: Required<ShellTransfer>;
  readonly strings: ShellStrings;
  readonly tiles: TileConfig;
  /** Undefined = the browser's. */
  readonly locale: string | undefined;
  readonly cardStyleSheets: readonly CSSStyleSheet[];
}

type ConfigOption =
  | "chrome"
  | "strings"
  | "tiles"
  | "locale"
  | "dock"
  | "transfer"
  | "cardStyleSheets";

export function shellConfigOf(
  options: { readonly [K in ConfigOption]?: ShellOptions[K] | undefined } = {},
): ShellConfig {
  const { chrome, strings, tiles, locale, dock, transfer, cardStyleSheets } = options;
  const valid = typeof locale === "string" && locale.trim() !== "" ? locale : undefined;
  return {
    chrome: {
      numbers: chrome?.numbers ?? true,
      cardIds: chrome?.cardIds ?? true,
      cardIdLine: chrome?.cardIdLine ?? false,
      crumbTrail: chrome?.crumbTrail ?? true,
      recent: chrome?.recent ?? true,
      openGlyph: chrome?.openGlyph ?? false,
      dragOpacity: opacityOf(chrome?.dragOpacity, DRAG_OPACITY),
      dragSourceOpacity: opacityOf(chrome?.dragSourceOpacity, DRAG_SOURCE_OPACITY),
    },
    dock: { bottom: dock?.bottom === true, placeholder: dock?.placeholder !== false },
    transfer: { import: transfer?.import !== false, export: transfer?.export !== false },
    strings: { ...DEFAULT_SHELL_STRINGS, ...strings },
    tiles: tileConfigOf(tiles),
    locale: valid,
    cardStyleSheets: cardStyleSheets ?? [],
  };
}

/** The app host's wording from the shell's. */
export function appHostWords(strings: ShellStrings): AppHostWords {
  return {
    reload: strings.appReload,
    notResponding: strings.appNotResponding,
    noApp: strings.appNone,
    openLink: strings.appOpenLink,
  };
}

/** The locale the shells format and pluralise in; undefined = the browser's. */
let pageLocale: string | undefined;

/** Made on first use for the page locale. */
let pluralRules: Intl.PluralRules | undefined;
const dateFormats = new Map<Intl.DateTimeFormatOptions, Intl.DateTimeFormat>();

const MEDIUM_DATE: Intl.DateTimeFormatOptions = { dateStyle: "medium" };
const SHORT_DATE: Intl.DateTimeFormatOptions = { dateStyle: "short" };
const SHORT_TIME: Intl.DateTimeFormatOptions = { timeStyle: "short" };
const SHORT_DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };
const MONTH_DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

function dateText(time: number | Date, options: Intl.DateTimeFormatOptions): string {
  const format = dateFormats.get(options) ?? new Intl.DateTimeFormat(pageLocale, options);
  dateFormats.set(options, format);
  return format.format(time);
}

/**
 * Sets the locale of dates and plural blocks. Each mount calls it; the latest mount's wins on a
 * page.
 */
export function setShellLocale(locale: string | undefined): void {
  if (locale === pageLocale) return;
  pageLocale = locale;
  pluralRules = undefined;
  dateFormats.clear();
}

/** The locale the shells format in; undefined = the browser's. */
export function shellLocale(): string | undefined {
  return pageLocale;
}

function pluralOf(n: number): Intl.LDMLPluralRule {
  pluralRules ??= new Intl.PluralRules(pageLocale);
  return pluralRules.select(n);
}

/**
 * `template` with its plural blocks resolved (an ICU-style subset): `{n, plural, =0 {none} one {#
 * card} other {# cards}}` takes the exact `=N` branch, else the locale's category for `values.n`,
 * else `other`; `#` is the number.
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

/** `template` with its plural blocks resolved and each `{key}` replaced by `values[key]`. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  const expanded = template.includes("plural,") ? resolvePlurals(template, values) : template;
  return expanded.replace(/\{(\w+)\}/g, (all, key: string) =>
    key in values ? String(values[key]) : all,
  );
}

/**
 * The accessible name of the top bar's Jump button and the switcher: the placeholder without its
 * ellipsis.
 */
export function jumpLabel(strings: ShellStrings): string {
  return strings.jumpPlaceholder.replace(/(…|\.\.\.)$/, "");
}

/**
 * A refusal in the app's words: the card type's own text as is, else `strings.refusals`, else the
 * default reason.
 */
export function refusalText(strings: ShellStrings, refusal: Refusal): string {
  if (refusal.byType) return refusal.reason;
  return strings.refusals[refusal.code]?.(refusal.params) ?? refusal.reason;
}

/** The text of a tool's error result, a refusal in the app's words. */
export function resultText(strings: ShellStrings, result: ToolResult): string | undefined {
  const refusal = refusalOfResult(result);
  return refusal ? refusalText(strings, refusal) : result.content[0]?.text;
}

/** A card type's name in the app's words. */
export function typeLabel(
  strings: ShellStrings,
  def: { readonly type: string; readonly label: string },
): string {
  return strings.typeNames[def.type] ?? def.label;
}

/** The name of card type `type` in the app's words, or `type` itself when it is not registered. */
export function typeNameOf(strings: ShellStrings, type: string): string {
  const def = getCardType(type);
  return def ? typeLabel(strings, def) : type;
}

/**
 * `n` worded by `many` when it holds a plural block (every form in one template), else by `one`
 * when it is 1.
 */
export function counted(n: number, one: string, many: string): string {
  if (many.includes("plural,")) return fill(many, { n });
  return n === 1 ? one : fill(many, { n });
}

/** A local date; "" for an invalid ISO time. */
export function localDate(iso: string): string {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : dateText(time, MEDIUM_DATE);
}

/** A local date and time; "" for an invalid or unset (epoch) ISO time. */
export function localDateTime(iso: string): string {
  const time = Date.parse(iso);
  return time > 0 ? dateText(time, SHORT_DATE_TIME) : "";
}

/**
 * A short last-change stamp: the time on `now`'s day, month and day in its year, else the date; ""
 * for an invalid or unset (epoch) ISO time.
 */
export function shortWhen(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  if (!(time > 0)) return "";
  const at = new Date(time);
  const today = new Date(now);
  if (at.getFullYear() !== today.getFullYear()) return dateText(at, SHORT_DATE);
  if (at.toDateString() !== today.toDateString()) return dateText(at, MONTH_DAY);
  return dateText(at, SHORT_TIME);
}

/** A delete dialog's sentence on link cards, with a leading space; "" without links. */
export function linksSentence(strings: ShellStrings, links: number): string {
  return links > 0 ? ` ${counted(links, strings.deleteLinksOne, strings.deleteLinks)}` : "";
}

/** The permanent-delete dialog's text for `title` with `count` cards inside it. */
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

export interface ConfirmWording {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
}

/**
 * The Empty trash dialog's wording for `n` items and `links` link cards left pointing to nothing.
 */
export function emptyTrashConfirm(strings: ShellStrings, n: number, links: number): ConfirmWording {
  return {
    title: strings.emptyTrashTitle,
    message: `${counted(n, strings.emptyTrashBodyOne, strings.emptyTrashBody)}${linksSentence(strings, links)}`,
    confirmLabel: strings.emptyTrash,
  };
}

/** Whether `node` shows its outline number: `chrome.numbers` and the type's `display.number`. */
export function numberShown(config: ShellConfig, node: CardNode): boolean {
  return config.chrome.numbers && showsNumber(node.type);
}

/** `number`, or "" where `node` hides it. */
export function shownNumber(config: ShellConfig, node: CardNode, number: string): string {
  return numberShown(config, node) ? number : "";
}

/**
 * Whether `node`'s UUID and Copy card ID show: `chrome.cardIds` and the type's `display.cardId`.
 */
export function showsCardId(config: ShellConfig, node: CardNode): boolean {
  return config.chrome.cardIds && getCardType(node.type)?.display?.cardId !== false;
}

/** An icon caption's tooltip: number and title (the caption draws the title only). */
export function iconTooltip(number: string, title: string): string {
  return number ? `${number} ${title}` : title;
}

export function showsCardIdLine(config: ShellConfig, node: CardNode): boolean {
  return config.chrome.cardIdLine && showsCardId(config, node);
}

/**
 * Plus's label (spec 05-shell §4.2): `addType` with the default child type, or `addCard` when that
 * is `container` or not registered.
 */
export function addLabel(strings: ShellStrings, node: CardNode): string {
  const childType = childTypeOf(getCardType(node.type));
  const child = childType === DEFAULT_CARD_TYPE ? undefined : getCardType(childType);
  return child
    ? fill(strings.addType, { type: typeLabel(strings, child).toLowerCase() })
    : strings.addCard;
}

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
 * What the storage banner shows: a failed save, a failed device cache write, or the size warning.
 */
export interface StorageBanner {
  readonly kind: "error" | "cache" | "size";
  readonly text: string;
  /** Sign in after a 401; only with `error`. */
  readonly loginUrl?: string;
}

/**
 * The storage banner, or null. One at a time: the save failure first, then the device cache, then
 * the size warning.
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

/** The notice for local edits a delete elsewhere overrode, or null when none. */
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

/** The notice for changes the server refused, or null when none. */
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
