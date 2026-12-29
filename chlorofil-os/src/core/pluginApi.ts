/**
 * The public plugin API: everything a card type is written against, and nothing else of core. The
 * guide is docs/plugin-api.md. Framework-free: a view is a DOM-level `CardView` written in any
 * framework through its adapter, or in none.
 *
 * Trust model (spec 02-card-types §5.6): `registerCardType` takes in-realm definitions from
 * first-party build-time modules only. Third-party types are manifests (data) turned into
 * definitions by `iframeCardType`, and run only as iframe cards, so none of their code runs in the
 * shell's realm. A card whose type is not registered (a plugin removed or not loaded) renders as
 * Unknown type with its data kept.
 */
export {
  type AnyCardAction,
  type AppCommands,
  batchAction,
  type BatchActionDef,
  type BatchItem,
  cardAction,
  type CommandEntries,
  type CommandEntry,
  type NewCard,
  registerCardType,
  registerCommands,
  type CardActionDef,
  type CardDisplay,
  type CardMessages,
  type CardMeta,
  type CardTypeDef,
  type ChildSummary,
  type ControlAction,
  type DeletedCardInfo,
  type IconRef,
  type Lazy,
  type NamingContext,
  type ReadScope,
  type RecommendedAction,
  type SettingsRow,
  type Summary,
  type SummaryEnv,
  type SummaryRead,
  type SummaryTone,
  type ThumbnailSize,
  type ToolRequest,
  type UnavailableControl,
  type ActionLoadIO,
  type RollupFact,
  type RollupOp,
} from "./registry";
export { rollUpFacts } from "./rollup";
export { type TileSpan, type TileSpanLimits } from "./tiles";
export {
  CARD_ATTR,
  LAYOUT_NAMES,
  SIZE_ATTR,
  type CardLayoutOptions,
  type LayoutColumn,
  type LayoutField,
  type LayoutName,
  type LayoutSpec,
  type AddChildOptions,
  type AppBridge,
  type AppPendingCall,
  type AppToolCall,
  type BaseContext,
  type BlobAccess,
  type CardContext,
  type CardSize,
  type CardView,
  type CardViewHandle,
  type DataUpdater,
  type Disposable,
  type FullContext,
  type IconContext,
  type ReadContext,
  type ThemeContext,
  type ThumbnailContext,
} from "./view";
export type {
  CardQuery,
  CardQueryGroup,
  CardQueryResult,
  CardRead,
  FieldRef,
  Filter,
  MetaField,
  SortKey,
} from "./query";
export type { RefRead } from "./refs";
export {
  type FunctionDef,
  type FunctionEnv,
  type FunctionPolicy,
  registerFunction,
  setFunctionPolicy,
} from "./functions";
export {
  type AppSource,
  type AppStateData,
  type AppToolDecl,
  iframeCardType,
  type IframeCardManifest,
  KEY_NOTIFICATION,
} from "./iframeCardType";
export {
  ADD_CHILD_EVENT,
  FOCUS_CHANGE_EVENT,
  NAVIGATE_EVENT,
  SAVE_ERROR_EVENT,
  SET_DATA_EVENT,
  THEME_CHANGE_EVENT,
  TOOL_CALLED_EVENT,
  ZOOM_OUT_EVENT,
  type AddChildDetail,
  type FocusChangeDetail,
  type InboundEventMap,
  type NavigateDetail,
  type SaveErrorDetail,
  type SetDataDetail,
  type ThemeChangeDetail,
  type ToolCalledDetail,
  type WorkspaceEventMap,
} from "./events";
export type {
  Caller,
  CallerKind,
  ToolAnnotations,
  ToolDescriptor,
  ToolFile,
  ToolFileData,
  ToolResult,
} from "./commandTypes";
export type { BlobInfo } from "./blobs";
export { DESTRUCTIVE, IDEMPOTENT, MUTATING, READ_ONLY } from "./tools/common";
export type { FromSchema, JsonObject, JsonSchema, JsonValue, ObjectSchema } from "./jsonSchema";
export { isRefusal, type Refusal, type RefusalCode } from "./refusal";
export type { CardId, CardRef, FnRef, ThemeMode, ThemePreference } from "./model";
export type { PathEntry } from "./pathContext";
export type { LinkTarget } from "./links";

/**
 * The theme tokens a view reads (spec 05-shell §8): shadcn/ui names, colours as HSL channels
 * consumed as `hsl(var(--card))`, `--radius` a length. Renaming or removing one changes this
 * contract.
 */
export const THEME_TOKENS = [
  "--background",
  "--foreground",
  "--card",
  "--card-foreground",
  "--popover",
  "--popover-foreground",
  "--primary",
  "--primary-foreground",
  "--secondary",
  "--secondary-foreground",
  "--muted",
  "--muted-foreground",
  "--accent",
  "--accent-foreground",
  "--destructive",
  "--destructive-foreground",
  "--border",
  "--input",
  "--ring",
  "--radius",
] as const;

/**
 * Optional ChloroFilOS tokens, each read with its shadcn fallback, e.g.
 * `hsl(var(--chlorofil-success, var(--muted-foreground)))`.
 */
export const CHLOROFIL_TOKENS = {
  "--chlorofil-desktop": "--background",
  "--chlorofil-success": "--muted-foreground",
  "--chlorofil-warning": "--muted-foreground",
  "--chlorofil-info": "--muted-foreground",
} as const;
