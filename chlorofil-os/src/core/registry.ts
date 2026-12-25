/**
 * Card-type registry (spec 02-card-types §2.1): a module-level map of type definitions. Everything
 * above `views` is pure data or pure functions, so core computes summaries, validation and card
 * actions without loading any view code or framework. No framework imports.
 */
import type { BlobInfo } from "./blobs";
import type { CallerKind, ToolAnnotations } from "./commandTypes";
import {
  conforms,
  isJsonValue,
  isPlainObject,
  type FromSchema,
  type JsonObject,
  type JsonSchema,
  type JsonValue,
  type ObjectSchema,
} from "./jsonSchema";
import { evaluate, type FunctionPolicy, functionsRevision } from "./functions";
import {
  CAPABILITY_KEYS,
  capabilitiesOf,
  type CardCapabilities,
  type CardId,
  type CardNode,
  liveChildren,
} from "./model";
import { isPrivatePaths, type PrivatePath, stripPaths } from "./privatePaths";
import { messageOf, type Refusal } from "./refusal";
import type { PathEntry } from "./pathContext";
import type { CardQuery } from "./query";
import type { RefRead } from "./refs";
import { type TileShape, type TileSpanLayer, type TileSpanLimits, typeTileProblems } from "./tiles";
import type { CardView, FullContext, IconContext, ThumbnailContext } from "./view";

export type SummaryTone = "neutral" | "info" | "success" | "warning" | "danger";

/**
 * How a thumbnail's shell child icons preview the children (decision 189): the icon grid, compact
 * rows (type icon and title) or a compact table (title, type, last change).
 */
export const CHILD_PREVIEWS = ["icons", "list", "table"] as const;

export type ChildPreview = (typeof CHILD_PREVIEWS)[number];

/**
 * What a card shows when it is not focused (spec 02-card-types §3). JSON-serialisable; a
 * `Readonly<{…}>` alias rather than an interface, so it is assignable to `JsonValue` in tool
 * results.
 */
export type Summary = Readonly<{
  /** ≤ 140 characters. */
  readonly text?: string;
  readonly status?: { readonly label: string; readonly tone: SummaryTone };
  /** ≤ 3 shown. */
  readonly metrics?: readonly {
    readonly label: string;
    readonly value: string | number;
    readonly unit?: string;
  }[];
  /** 0..1. */
  readonly progress?: number;
  /**
   * Machine-readable, any JSON per key (spec 04-facts-query §1.1, decision 148): a `{ ref }` value
   * is a reference, a `{ fn, args }` value is evaluated when the summary is made.
   */
  readonly facts?: Readonly<Record<string, JsonValue>>;
  /**
   * ISO time (spec 04-facts-query §7, decision 163): the summary is recomputed at the first tick at
   * or after it, and the type's `onWake` action runs.
   */
  readonly wakeAt?: string;
  /**
   * A short value the shell shows icon-size on the card's icon tile, thumbnail header,
   * navigation-tree row and switcher option (spec 02-card-types §2.7, 05-shell §4.11, decision
   * 161).
   */
  readonly badge?: { readonly value: string | number; readonly tone?: SummaryTone };
}>;

/**
 * A card's identity as views and tools see it (spec 02-card-types §2.1), with its meta stamps
 * (decision 150) and its lock (decision 158); an inferred type, so it is JSON. `childCount` counts
 * live children (bin items excluded).
 */
export function cardMetaOf(node: CardNode, number: string, locked = false) {
  return {
    id: node.id,
    title: node.title,
    type: node.type,
    number,
    childCount: liveChildren(node).length,
    capabilities: { ...capabilitiesOf(node) },
    locked,
    createdAt: node.createdAt,
    createdBy: node.createdBy,
    updatedAt: node.updatedAt,
    updatedBy: node.updatedBy,
  };
}

export type CardMeta = ReturnType<typeof cardMetaOf>;

export type ChildSummary = Readonly<{ meta: CardMeta; summary: Summary }>;

/**
 * What `summarize` gets besides data and children (spec 02-card-types §3, 04-facts-query §1.3): the
 * evaluation time; with `reads: ["refs"]` every card referenced from the card's data and facts
 * resolved; with `reads: ["query"]` the matches of `queryOf(data)` in the read scope.
 */
export type SummaryEnv = Readonly<{
  now: string;
  refs?: ReadonlyMap<CardId, RefRead>;
  matches?: readonly ChildSummary[];
}>;

/** What a type's summary may read besides its children (spec 02-card-types §3). */
export type SummaryRead = "refs" | "query";

/**
 * Whose subtree a type's views read (spec 04-facts-query §3.1, decision 153): its own, its
 * parent's, or the nearest ancestor's of a type (none: its own).
 */
export type ReadScope = "subtree" | "parent" | { readonly ancestor: string };

/**
 * What `suggestTitle` sees (spec 02-card-types §6): root..parent of the new card, its siblings, and
 * its data when the add, move or copy has any (not yet checked against the type: check it before
 * reading it, as a file type reads its file name).
 */
export type NamingContext = Readonly<{
  ancestors: readonly PathEntry[];
  siblings: readonly CardMeta[];
  data?: unknown;
}>;

/**
 * `name`: a lucide icon in kebab-case ("folder", "file-text"); `svg`: inline markup on a 24×24
 * viewBox with `stroke="currentColor"`. The shell resolves and sanitises both.
 */
export type IconRef = { readonly name: string } | { readonly svg: string };

/** A view, or a loader for it (`() => import("./view")`, spec 03-views §1.3). */
export type Lazy<T> = T | (() => Promise<T | { readonly default: T }>);

/** A registry call (caller `ui`) a recommended action makes. */
export interface ToolRequest {
  readonly name: string;
  readonly args: JsonObject;
}

/**
 * A suggested next step (DS §3.9): data the full view renders as a button, not UI. Exactly one of
 * `onClick` or `tool`: `onClick` runs with the full view's context (e.g. `ctx.addChild("note")`)
 * and returns the refusal of the `ctx` call it made, if any, which the shell shows; `tool` is a
 * registry call, for steps no `ctx` function takes, such as a picker or an import, built inside
 * `recommendedActions` when it needs the card's id.
 */
export type RecommendedAction = {
  readonly label: string;
  readonly icon: IconRef;
  /** Default: `primary` for the first, `secondary` for the rest. */
  readonly intent?: "primary" | "secondary";
} & (
  | { onClick(ctx: FullContext): Refusal | undefined; readonly tool?: never }
  | { readonly tool: ToolRequest; readonly onClick?: never }
);

/**
 * Toolbar buttons and card-menu items (spec 05-shell §4.1, §3) a type may override (plan decision
 * 67c). `share` covers every share entry: the toolbar Share button and the menu's Copy link.
 */
export type ControlAction =
  | "add"
  | "rename"
  | "move"
  | "copy"
  | "settings"
  | "share"
  | "pin"
  | "delete"
  | "open"
  | "zoomOut";

/**
 * A type's override of a control (plan decision 67): `disable` keeps it visible with the reason
 * while the card cannot use it, `hide` removes it then, `never` removes it always (spec
 * 02-card-types §2.1).
 */
export type UnavailableControl = "hide" | "disable" | "never";

/**
 * The `thumbnailSize` frame (spec 02-card-types §2.1, DS §2.4.2), mapped to a tile span (decision
 * 213): `compact` 1×1, `regular` 1×2 (default), `wide` 2×2; also a tile body's size class
 * (`tileSizeClass`).
 */
export type ThumbnailSize = "compact" | "regular" | "wide";

/** The fixed rows of the Settings dialog (spec 05-shell §4.4), in their default order. */
export const SETTINGS_ROWS = ["uuid", "type", "number", "homePath", "childCount", "links"] as const;

export type SettingsRow = (typeof SETTINGS_ROWS)[number];

/**
 * Shell chrome a type leaves out (spec 02-card-types §2.1): the outline number, the UUID with Copy
 * card ID, and the shell-rendered recommended actions (for a view that renders its own).
 */
export interface CardDisplay {
  readonly number?: false;
  readonly cardId?: false;
  readonly recommendedActions?: false;
}

/**
 * Refusal texts in the app's words (spec 02-card-types §2.1). `cannotHold` is the parent type's
 * text when it refuses a child type; `invalidData` the child type's text when its `isValid` fails;
 * `cannotLiveIn` the child type's text when its `allowedParents` excludes the parent's type
 * (`parentNotAllowed`).
 */
export interface CardMessages {
  cannotHold?(child: CardTypeDef): string;
  readonly invalidData?: string;
  cannotLiveIn?(parent: CardTypeDef): string;
}

/**
 * A card-type action (spec 07-commands §6): registered as the tool `card.<type>.<name>`, with
 * `cardId` added to `inputSchema`. `run` is pure and synchronous and gets `args` already validated
 * against `inputSchema`, typed by it (`FromSchema<S>`; write the action with `cardAction` to infer
 * `S`); returning the same `data` reference means no change. A type stores its actions as
 * `CardActionDef<D>` (any schema).
 */
export interface CardActionDef<D, S extends ObjectSchema = ObjectSchema> {
  readonly title: string;
  /** ≤ 500 characters. */
  readonly description: string;
  /** spec 07-commands §10 subset, an object schema. */
  readonly inputSchema: S;
  readonly outputSchema?: JsonSchema;
  readonly annotations: ToolAnnotations;
  /**
   * Who may list and call the tool (spec 07-commands §6). Default: `ui`, `assistant` and
   * `external`, plus `iframe` on a type with `iframe` (its own frame, for its own card only).
   */
  readonly exposedTo?: readonly CallerKind[];
  /**
   * `false`: the action's changes write no audit entry and are not undoable on their own (spec
   * 07-commands §7), e.g. the assistant card saving its conversation. Default: logged.
   */
  readonly audited?: false;
  /** Runs on a locked card (spec 01-model §5, decision 158): the way to unlock it. */
  readonly whileLocked?: true;
  /**
   * The server-backed half of an async action (spec 07-commands §6.1, decision 304): awaited
   * before `run` (a fetch of the application's API), its JSON result passed to `run` as `loaded`.
   * It never writes; `io.signal` aborts with the call.
   */
  load?(data: D, args: FromSchema<S>, io: ActionLoadIO): Promise<JsonValue>;
  run(
    data: D,
    args: FromSchema<S>,
    loaded?: JsonValue,
  ): { readonly data: D; readonly result: JsonValue };
}

/** What an async action's `load` gets beside the data and arguments (decision 304). */
export interface ActionLoadIO {
  readonly cardId: CardId;
  readonly signal?: AbortSignal;
}

/**
 * A card-type action whose `run` gets `args` typed from its own `inputSchema` (a `const` schema
 * literal), stored as `CardActionDef<D>`. `run` and `load` see only arguments that conform to the schema:
 * anything else (an action dispatched without the registry) throws before it, which the action's
 * tool reports as `actionFailed`.
 */
export function cardAction<D, const S extends ObjectSchema>(
  def: CardActionDef<D, S>,
): CardActionDef<D> {
  const fit = (args: unknown): FromSchema<S> => {
    if (!conforms(def.inputSchema, args)) throw new Error("The arguments do not fit the action");
    return args;
  };
  const load = def.load?.bind(def);
  return {
    ...def,
    run: (data, args, loaded) => def.run(data, fit(args), loaded),
    ...(load
      ? {
          load: async (data: D, args: unknown, io: ActionLoadIO) => load(data, fit(args), io),
        }
      : {}),
  };
}

/**
 * A card a batch action creates (spec 07-commands §6.2, decision 157): under `parentId`, of `type`,
 * with `title` (auto-named without) and `data` (the type's default without). Every one passes the
 * create checks of `workspace.card.create`.
 */
export interface NewCard {
  readonly parentId: CardId;
  readonly type: string;
  readonly title?: string;
  readonly data?: JsonValue;
}

/** One card a batch action runs over: its id and its data (function references kept). */
export interface BatchItem<D> {
  readonly id: CardId;
  readonly data: D;
}

/**
 * A batch card-type action (spec 07-commands §6.2, decision 157): registered as
 * `card.<type>.<name>` with `cardIds` (1–500 cards of the type, in order) added to `inputSchema`.
 * `run` is pure and synchronous: it gets every card's data and returns the new data by id (a card
 * left out, or given its own data object, does not change), the cards to create, and `result`. The
 * call is one dispatch of the data, one audit entry and one undo step; any refusal refuses all of
 * it.
 */
export interface BatchActionDef<D, S extends ObjectSchema = ObjectSchema> {
  readonly title: string;
  /** ≤ 500 characters. */
  readonly description: string;
  readonly inputSchema: S;
  readonly outputSchema?: JsonSchema;
  readonly annotations: ToolAnnotations;
  readonly exposedTo?: readonly CallerKind[];
  readonly audited?: false;
  readonly whileLocked?: true;
  readonly batch: true;
  run(
    items: readonly BatchItem<D>[],
    args: FromSchema<S>,
  ): {
    readonly data: Readonly<Record<CardId, D>>;
    readonly create?: readonly NewCard[];
    readonly result: JsonValue;
  };
}

/** A type's action of either kind (spec 07-commands §6). */
export type AnyCardAction<D> = CardActionDef<D> | BatchActionDef<D>;

/** Whether `action` is a batch action (`batch: true`, spec 07-commands §6.2). */
export function isBatchAction<D>(action: AnyCardAction<D>): action is BatchActionDef<D> {
  return (action as { readonly batch?: unknown }).batch === true;
}

/**
 * A batch action whose `run` gets `args` typed from its own `inputSchema`, stored as
 * `BatchActionDef<D>` with `batch: true` set (the caller may leave it out); arguments that do not
 * conform throw before `run` (`actionFailed`).
 */
export function batchAction<D, const S extends ObjectSchema>(
  def: Omit<BatchActionDef<D, S>, "batch"> & { readonly batch?: true },
): BatchActionDef<D> {
  return {
    ...def,
    batch: true,
    run: (items, args) => {
      if (!conforms(def.inputSchema, args)) throw new Error("The arguments do not fit the action");
      return def.run(items, args);
    },
  };
}

/**
 * What a command entry's `when`, `icon` and `label` read (spec 02-card-types §2.7, decisions 270,
 * 293): the data and summary of the card the entry is shown for, or of its `from` card, and the id
 * and type of the card it is shown for.
 */
export type CommandEntryRead<T> = (
  data: unknown,
  summary: Summary,
  card: { readonly id: CardId; readonly type: string },
) => T;

/**
 * One type-defined command entry (spec 02-card-types §2.7, decisions 161, 199): a type's `action`
 * on the card (`cardId` filled; `label` defaults to the action's title) or any `tool` call, both
 * caller `ui`; a tool's `args` may be a function of the id of the card the entry is shown for.
 * `when` hides it for a card whose data and summary do not call for it; its third argument is
 * that card's id and type (decision 270), so an entry can single out the root (`ROOT_ID`).
 * `icon` and `label` may be functions of the same, and `from` names a card type whose first live
 * card's data and summary the three read instead, the entry hidden while there is none, so an
 * entry can show another card's state, such as a play button that turns to pause (decision 293).
 */
export type CommandEntry = {
  readonly label?: string | CommandEntryRead<string>;
  readonly icon?: IconRef | CommandEntryRead<IconRef>;
  readonly from?: string;
  when?(
    data: unknown,
    summary: Summary,
    card: { readonly id: CardId; readonly type: string },
  ): boolean;
} & (
  | { readonly action: string; readonly args?: JsonObject; readonly tool?: never }
  | {
      readonly tool: {
        readonly name: string;
        readonly args: JsonObject | ((cardId: CardId) => JsonObject);
      };
      readonly action?: never;
    }
);

/** Where a type's entries show (spec 05-shell §4.11): card menu, toolbar, command palette. */
export interface CommandEntries {
  readonly menu?: readonly CommandEntry[];
  readonly toolbar?: readonly CommandEntry[];
  readonly palette?: readonly CommandEntry[];
}

/** The app's entries (`registerCommands`): for the cards of `types` (absent = every type). */
export interface AppCommands extends CommandEntries {
  readonly types?: readonly string[];
}

/** The app's command entries, in registration order. */
const appCommands = new Set<AppCommands>();

/**
 * The app adds command entries for the cards of some types, or of every type (spec 02-card-types
 * §2.7); returns the function that removes them. Every shell lists them after the type's own.
 */
export function registerCommands(entries: AppCommands): () => void {
  appCommands.add(entries);
  changed();
  return () => {
    if (appCommands.delete(entries)) changed();
  };
}

/**
 * The entries of `place` for a card of `type`: its type's, then the app's (spec 05-shell §4.11).
 */
export function commandEntriesOf(
  type: string,
  place: keyof CommandEntries,
): readonly CommandEntry[] {
  const own = types.get(type)?.commands?.[place] ?? [];
  const app = [...appCommands].flatMap((e) =>
    !e.types || e.types.includes(type) ? (e[place] ?? []) : [],
  );
  return app.length === 0 ? own : [...own, ...app];
}

/**
 * The `ui` call `entry` makes for the card `card` (spec 02-card-types §2.7, decision 199): its
 * type's action with `cardId` (`cardIds: [id]` for a batch action) over the entry's `args`, or its
 * tool with `args`, called with the card's id when a function.
 */
export function commandEntryCall(
  card: { readonly id: CardId; readonly type: string },
  entry: CommandEntry,
): { readonly tool: string; readonly args: JsonObject } {
  if (entry.tool) {
    const { name, args } = entry.tool;
    return { tool: name, args: typeof args === "function" ? args(card.id) : args };
  }
  const action = types.get(card.type)?.actions?.[entry.action];
  const ids = action && isBatchAction(action) ? { cardIds: [card.id] } : { cardId: card.id };
  return { tool: actionToolName(card.type, entry.action), args: { ...entry.args, ...ids } };
}

/** What a type's `onDelete` learns of a card deleted for good (spec 02-card-types §2.1). */
export type DeletedCardInfo = Readonly<{
  id: string;
  type: string;
  title: string;
  /** Root..parent at the time of the delete. */
  path: readonly PathEntry[];
}>;

/**
 * A card type (spec 02-card-types §2.1). Functions use method syntax so a definition of
 * `CardTypeDef<NoteData>` can be stored with the others; core calls them only with data that passed
 * `isValid`. `controls` overrides decision 67 per control (data only; the shell applies it): by
 * default a control the type can never use is hidden and one unavailable for now is disabled.
 * `display`, `thumbnailSize`, `settingsRows` and `messages` absent = the default chrome and
 * wording.
 */
export interface CardTypeDef<D = unknown> {
  readonly type: string;
  /** "Card", "Note". */
  readonly label: string;
  readonly icon: IconRef;
  defaultData(): D;
  isValid(data: unknown): data is D;
  /** Pure; resets fields a copy must not keep (spec 05-shell §4.9). Default: a structural clone. */
  copyData?(data: D): D;
  readonly acceptsChildren: false | "any" | readonly string[];
  /** What Plus creates; default "container". */
  readonly defaultChildType?: string;
  /**
   * The placement fields (spec 02-card-types §2.1, 01-model §6): the parent types a card of this
   * type may live under (absent = any; the parent's `acceptsChildren` must allow it too), at most
   * `maxChildren` direct children of a card of this type, at most `maxPerParent` cards of this
   * type under one parent, at most one card of a `singleton` type outside trash. Counts exclude
   * cards in trash. `defaultCapabilities` is stamped on a new card by `addChild`.
   */
  readonly allowedParents?: readonly string[];
  readonly maxChildren?: number;
  readonly maxPerParent?: number;
  readonly singleton?: true;
  readonly defaultCapabilities?: Readonly<Partial<CardCapabilities>>;
  /**
   * An archive bin for its descendants (spec 01-model §4, decision 159): `workspace.card.archive`
   * puts a card into its nearest ancestor of such a type, as a binned child kept out of query,
   * search and rollups, never purged, restored to its origin.
   */
  readonly archive?: true;
  /**
   * Makes the card read-only to every caller while it returns true (spec 01-model §5, decision
   * 158); pure, given the data (private paths removed, function references evaluated) and the
   * card's summary. `whileLocked` actions still run.
   */
  locked?(data: D, summary: Summary): boolean;
  /** With `locked`: every descendant is locked while the card is. */
  readonly lockSubtree?: true;
  /**
   * Data paths visible only to a grant level (spec 01-model §8, decision 165): JSON Pointers into
   * `data`; the backend strips them for lower grants, and `summarize`, `locked` and facts never
   * see them.
   */
  readonly privatePaths?: readonly PrivatePath[];
  /**
   * A leaf type (spec 02-card-types §2.4, decision 156): holds no children (`acceptsChildren:
   * false` required), renders inside its parent's full view and layout rows, never as a grid tile,
   * a navigation-tree row, the stage card or the dock; still a card for tools, audit, search and
   * references.
   */
  readonly leaf?: true;
  /**
   * Runtime fields (spec 02-card-types §2.6, decision 166): a field schema (an object schema of the
   * spec 07-commands §10 subset) per child type, applied to this card's children of that type
   * when the child type sets `fields`.
   */
  fieldsFor?(data: D): Readonly<Record<string, ObjectSchema>>;
  /**
   * How `ctx.mountChildIcons` previews this card's children in its thumbnail (decision 189):
   * `icons` (also without it), `list` or `table`.
   */
  childPreview?(data: D): ChildPreview;
  /**
   * Cards of this type keep runtime field values in `data.fields` (spec 02-card-types §2.6): core
   * checks their data with `isValid` without `fields`, and `fields` against the parent's schema.
   */
  readonly fields?: true;
  /** Card-menu, toolbar and palette entries bound to its actions (spec 02-card-types §2.7). */
  readonly commands?: CommandEntries;
  /**
   * Pure and synchronous (spec 02-card-types §3): with the same data, children, `env.refs`,
   * `env.matches` and `env.now` it returns the same summary. `data` arrives with its function
   * references evaluated.
   */
  summarize(data: D, children: readonly ChildSummary[], env: SummaryEnv): Summary;
  /**
   * The facts of this type's cards that a parent `container` rolls up (spec 04-facts-query §1.2,
   * decisions 277, 302): a name is summed, `{ fact, op }` rolls up by `op`; absent, every number
   * fact is summed. A rank or a percentage stays out of the sum.
   */
  readonly rollupFacts?: readonly RollupFact[];
  /** `"refs"`: `env.refs`; `"query"`: `env.matches` of `queryOf` (spec 02-card-types §3). */
  readonly reads?: readonly SummaryRead[];
  /**
   * The query whose matches `summarize` gets as `env.matches`; required with `reads: ["query"]`.
   */
  queryOf?(data: D): CardQuery;
  /**
   * An action of this type called with `{ now }` when the card's summary `wakeAt` passes (spec
   * 07-commands §6.2, decision 163); once per `wakeAt` value per client, so it must be idempotent.
   */
  readonly onWake?: string;
  /** Function names this type's values may call (spec 02-card-types §2.5); deny wins. */
  readonly functions?: FunctionPolicy;
  /** Selected data exposed to descendants (spec 04-facts-query §2). */
  provideContext?(data: D): JsonValue;
  /** A new card's title while `autoTitle` (spec 02-card-types §6). Default: "New <label>". */
  suggestTitle?(ctx: NamingContext): string;
  recommendedActions?(ctx: FullContext<D>): readonly RecommendedAction[];
  readonly actions?: Readonly<Record<string, AnyCardAction<D>>>;
  /** Model-readable text; the registry truncates it to 2KB UTF-8 (spec 08-assistant §3). */
  describe?(data: D): string;
  readonly controls?: Readonly<Partial<Record<ControlAction, UnavailableControl>>>;
  readonly display?: CardDisplay;
  /** Legacy, default `regular`: `tileSpan` wins over it (decision 213). */
  readonly thumbnailSize?: ThumbnailSize;
  /**
   * The tile's default span in a grid (decision 213); default the `thumbnailSize` mapping, 1×2.
   * `bp`: its span per breakpoint (decision 260).
   */
  readonly tileSpan?: TileSpanLayer;
  /** What the tile can be sized to: `min`, `max`, an `allowed` list (decision 213). */
  readonly tileSpans?: TileSpanLimits;
  /** The tile's default shape (decision 257); default the first `tileShapes`, else `rect`. */
  readonly tileShape?: TileShape;
  /** The shapes a card of this type can take (decision 257); default its one `tileShape`. */
  readonly tileShapes?: readonly TileShape[];
  /**
   * Whether a card of this type can be given another span (`workspace.card.setTile`); default true.
   */
  readonly resizable?: boolean;
  /**
   * Fixed Settings rows shown, in order; default all. `[]` with `views.settings`: the view only.
   */
  readonly settingsRows?: readonly SettingsRow[];
  readonly messages?: CardMessages;
  /**
   * The entity hook (spec 02-card-types §2.1): once per card of a permanently deleted subtree,
   * children first, after the delete committed; never on a soft delete or a restore. A throw or a
   * rejection is logged and announced; the delete stands.
   */
  onDelete?(data: D, info: DeletedCardInfo): void | Promise<void>;
  /**
   * The blobs a card of this type holds (spec 06-persistence-sync §10, decision 164): pure. A
   * permanent delete removes a blob once no card in the store holds it any more.
   */
  blobs?(data: D): readonly BlobInfo[];
  /**
   * The type is made from an uploaded file (decision 164): the data of a new card holding `blob`,
   * named `name`. Plus uploads the file first (`ui.file.add`); `workspace.card.create` refuses the
   * type while no blob store is advertised (`blobsUnavailable`) and without `data`.
   */
  fromFile?(blob: BlobInfo, name: string): D;
  /**
   * The full view hosts an MCP Apps iframe (spec 02-card-types §5): its full `ctx` gets `app`, and
   * its actions are exposed to its own frame (caller `iframe:<id>`) unless an action sets
   * `exposedTo`.
   */
  readonly iframe?: true;
  /**
   * The full view is an assistant conversation (spec 08-assistant §1): its full `ctx` gets
   * `assistant`, the shell's channel to the command registry and the model provider.
   */
  readonly assistant?: true;
  /**
   * Whose subtree the type's views read with `ctx.read` / `ctx.query` (spec 04-facts-query §3.1,
   * decisions 138, 153): `"subtree"` (default) the card's own, `"parent"` its parent's, as a query
   * view or a report placed beside the cards it reads needs, `{ ancestor: type }` the nearest
   * ancestor of that type's (none: its own). Assistant types read their parent's.
   */
  readonly readScope?: ReadScope;
  readonly views: {
    /** Default: the shell renders icon, number and title. */
    readonly icon?: Lazy<CardView<IconContext>>;
    readonly thumbnail: Lazy<CardView<ThumbnailContext>>;
    readonly full: Lazy<CardView<FullContext<D>>>;
    /** Mounted inside the Settings dialog (spec 05-shell §4.4). */
    readonly settings?: Lazy<CardView<FullContext<D>>>;
  };
}

/**
 * Whether a card's type is registered and its data valid (spec 02-card-types §2.1 data lifecycle).
 */
export type CardTypeStatus = "ok" | "unknown" | "invalid";

const TYPE_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
const MAX_DESCRIBE_BYTES = 2048;

const types = new Map<string, CardTypeDef>();
const listeners = new Set<() => void>();
let revision = 0;
let statusCache = new WeakMap<CardNode, CardTypeStatus>();
let describeCache = new WeakMap<CardNode, { readonly revision: number; readonly text: string }>();
let clock: () => Date = () => new Date();

/**
 * How a container rolls up one fact over its children (spec 04-facts-query §1.2, decision 302):
 * `sum` adds numbers; `min` / `max` keep the least or greatest number or string.
 */
export type RollupOp = "sum" | "min" | "max";

/** A `rollupFacts` entry: a fact name (summed), or a fact and its op (decision 302). */
export type RollupFact = string | { readonly fact: string; readonly op: RollupOp };

const ROLLUP_OPS: readonly RollupOp[] = ["sum", "min", "max"];

/** A `rollupFacts` entry as its fact and op (decision 302). */
export function rollupEntry(entry: RollupFact): { readonly fact: string; readonly op: RollupOp } {
  return typeof entry === "string" ? { fact: entry, op: "sum" } : entry;
}

const isRollupFact = (entry: unknown): boolean =>
  typeof entry === "string" ||
  (isPlainObject(entry) &&
    typeof entry["fact"] === "string" &&
    ROLLUP_OPS.some((op) => op === entry["op"]));

/**
 * The `rollupFacts` problem of a definition (decision 302): not a list of entries, or a fact given
 * another op than a registered type gives it, since one fact rolls up one way at every depth.
 */
function rollupProblems(type: string, value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(isRollupFact)) return ["rollupFacts"];
  const conflicts = (value as readonly RollupFact[]).map(rollupEntry).flatMap(({ fact, op }) => {
    const other = [...types.values()].find(
      (def) =>
        def.type !== type &&
        def.rollupFacts?.some((e) => {
          const theirs = rollupEntry(e);
          return theirs.fact === fact && theirs.op !== op;
        }),
    );
    return other ? [`rollupFacts (${fact} rolls up otherwise in ${other.type})`] : [];
  });
  return conflicts;
}

/**
 * The op the registered types give `fact` in their `rollupFacts` (spec 04-facts-query §1.2,
 * decision 302); `sum` when none names it.
 */
export function rollupOpOf(fact: string): RollupOp {
  for (const def of types.values()) {
    for (const entry of def.rollupFacts ?? []) {
      const { fact: name, op } = rollupEntry(entry);
      if (name === fact) return op;
    }
  }
  return "sum";
}

/** The tool name of a card-type action (spec 07-commands §3). */
export function actionToolName(type: string, action: string): string {
  return `card.${type}.${action}`;
}

const isView = (view: unknown): boolean =>
  typeof view === "function" || (isPlainObject(view) && typeof view["mount"] === "function");

const isCount = (value: unknown): boolean =>
  value === undefined || (Number.isInteger(value) && Number(value) >= 1);

const isNames = (value: unknown): boolean =>
  value === undefined || (Array.isArray(value) && value.every((n) => typeof n === "string"));

const isReadScope = (value: unknown): boolean =>
  value === undefined ||
  value === "subtree" ||
  value === "parent" ||
  (isPlainObject(value) &&
    typeof value["ancestor"] === "string" &&
    Object.keys(value).length === 1);

/**
 * The lifecycle fields' problems of a definition (spec 02-card-types §2.1): `archive` and
 * `lockSubtree` only `true`, `locked` a function, `lockSubtree` with `locked`, `privatePaths` JSON
 * Pointers with a level; `whileLocked` only `true` on an action.
 */
function lifecycleProblems(d: Readonly<Record<string, unknown>>): string[] {
  const actions = d["actions"];
  const flagsOk =
    !isPlainObject(actions) ||
    Object.values(actions).every(
      (a) => !isPlainObject(a) || a["whileLocked"] === undefined || a["whileLocked"] === true,
    );
  return [
    ...(d["archive"] === undefined || d["archive"] === true ? [] : ["archive"]),
    ...(d["locked"] === undefined || typeof d["locked"] === "function" ? [] : ["locked"]),
    ...(d["lockSubtree"] === undefined ||
    (d["lockSubtree"] === true && typeof d["locked"] === "function")
      ? []
      : ["lockSubtree (needs locked)"]),
    ...(d["privatePaths"] === undefined || isPrivatePaths(d["privatePaths"])
      ? []
      : ["privatePaths"]),
    ...(flagsOk ? [] : ["whileLocked"]),
  ];
}

/**
 * The `load` problems of a type's actions (spec 07-commands §6.1, decision 304): a function, and
 * only on a single-card action.
 */
function loadProblems(actions: unknown): string[] {
  if (!isPlainObject(actions)) return [];
  return Object.entries(actions).flatMap(([name, action]) => {
    if (!isPlainObject(action) || action["load"] === undefined) return [];
    return typeof action["load"] === "function" && action["batch"] !== true
      ? []
      : [`actions.${name}.load (a function, single-card actions only)`];
  });
}

/**
 * The `reads`, `queryOf`, `onWake`, `functions`, `rollupFacts` and action `load` problems of a
 * definition (spec 02-card-types §2.2).
 */
function readProblems(d: Readonly<Record<string, unknown>>): string[] {
  const reads = d["reads"];
  const actions = d["actions"];
  const wake = d["onWake"];
  const fns = d["functions"];
  const readsOk =
    reads === undefined ||
    (Array.isArray(reads) && reads.every((r) => r === "refs" || r === "query"));
  const queryOk =
    !Array.isArray(reads) || !reads.includes("query") || typeof d["queryOf"] === "function";
  const wakeOk =
    wake === undefined ||
    (typeof wake === "string" && isPlainObject(actions) && isPlainObject(actions[wake]));
  const fnsOk =
    fns === undefined || (isPlainObject(fns) && isNames(fns["allow"]) && isNames(fns["deny"]));
  return [
    ...(readsOk ? [] : ["reads"]),
    ...(queryOk ? [] : ["queryOf (reads query)"]),
    ...(wakeOk ? [] : ["onWake (not an action of the type)"]),
    ...(fnsOk ? [] : ["functions"]),
    ...rollupProblems(String(d["type"]), d["rollupFacts"]),
    ...loadProblems(actions),
  ];
}

/**
 * The `leaf`, `fields`, `fieldsFor`, `childPreview` and `commands` problems of a definition (spec
 * 02-card-types §2.2, §2.4, §2.6, §2.7): a leaf accepts no children; an entry names one of the
 * type's actions or a tool.
 */
function contributionProblems(d: Readonly<Record<string, unknown>>): string[] {
  const actions = d["actions"];
  const commands = d["commands"];
  const leafOk = d["leaf"] === undefined || (d["leaf"] === true && d["acceptsChildren"] === false);
  const entryOk = (entry: unknown) =>
    isPlainObject(entry) &&
    (typeof entry["action"] === "string"
      ? isPlainObject(actions) && isPlainObject(actions[entry["action"]])
      : isPlainObject(entry["tool"]) && typeof entry["tool"]["name"] === "string");
  const commandsOk =
    commands === undefined ||
    (isPlainObject(commands) &&
      Object.entries(commands).every(
        ([place, list]) =>
          ["menu", "toolbar", "palette"].includes(place) &&
          Array.isArray(list) &&
          list.every(entryOk),
      ));
  return [
    ...(leafOk ? [] : ["leaf (needs acceptsChildren: false)"]),
    ...(d["fields"] === undefined || d["fields"] === true ? [] : ["fields"]),
    ...(d["fieldsFor"] === undefined || typeof d["fieldsFor"] === "function" ? [] : ["fieldsFor"]),
    ...(d["childPreview"] === undefined || typeof d["childPreview"] === "function"
      ? []
      : ["childPreview"]),
    ...(commandsOk ? [] : ["commands"]),
  ];
}

/**
 * What is wrong with a definition (spec 02-card-types §2.1), checked at registration because a
 * definition may come from a plugin rather than typed first-party code: the pure fields, the
 * placement fields (`maxChildren` and `maxPerParent` integers ≥ 1, `defaultCapabilities` known
 * booleans), the tile fields (`typeTileProblems`), the two required views, and `defaultData()`
 * being valid JSON for the type.
 */
function definitionProblems<D>(def: CardTypeDef<D>): string[] {
  const d: Readonly<Record<string, unknown>> = def as unknown as Record<string, unknown>;
  const icon = d["icon"];
  const accepts = d["acceptsChildren"];
  const views = d["views"];
  const parents = d["allowedParents"];
  const caps = d["defaultCapabilities"];
  const pure = ["defaultData", "isValid", "summarize"].filter(
    (key) => typeof d[key] !== "function",
  );
  const problems = [
    ...(typeof d["label"] === "string" && d["label"].trim() ? [] : ["label"]),
    ...(isPlainObject(icon) && (typeof icon["name"] === "string" || typeof icon["svg"] === "string")
      ? []
      : ["icon"]),
    ...(accepts === false ||
    accepts === "any" ||
    (Array.isArray(accepts) && accepts.every((t) => typeof t === "string"))
      ? []
      : ["acceptsChildren"]),
    ...(parents === undefined ||
    (Array.isArray(parents) && parents.every((t) => typeof t === "string"))
      ? []
      : ["allowedParents"]),
    ...(isCount(d["maxChildren"]) ? [] : ["maxChildren"]),
    ...(isCount(d["maxPerParent"]) ? [] : ["maxPerParent"]),
    ...(d["singleton"] === undefined || d["singleton"] === true ? [] : ["singleton"]),
    ...(isReadScope(d["readScope"]) ? [] : ["readScope"]),
    ...readProblems(d),
    ...contributionProblems(d),
    ...lifecycleProblems(d),
    ...typeTileProblems(d),
    ...(caps === undefined ||
    (isPlainObject(caps) &&
      Object.entries(caps).every(
        ([k, v]) => CAPABILITY_KEYS.some((key) => key === k) && typeof v === "boolean",
      ))
      ? []
      : ["defaultCapabilities"]),
    ...(isPlainObject(views) && isView(views["thumbnail"]) && isView(views["full"])
      ? []
      : ["views.thumbnail and views.full"]),
    ...pure,
  ];
  if (pure.length === 0) {
    try {
      const data = def.defaultData();
      if (!isJsonValue(data) || !def.isValid(data)) problems.push("defaultData() (not valid)");
    } catch (error) {
      problems.push(`defaultData() (${messageOf(error)})`);
    }
  }
  return problems;
}

/**
 * Adds a type and announces it; the command registry then registers its actions as tools (spec
 * 07-commands §6) with its own name and schema checks (spec 07-commands §10). If that throws (an
 * invalid action, a keyword outside the subset), the type is removed again and the error rethrown.
 * Throws on an invalid or duplicate key and on an invalid definition (`definitionProblems`).
 * Returns the function that removes the type. The public plugin entry (spec 02-card-types §5.6):
 * only first-party build-time modules register in-realm definitions; third-party types are
 * `iframeCardType()`s.
 */
export function registerCardType<D>(def: CardTypeDef<D>): () => void {
  if (!TYPE_PATTERN.test(def.type) || types.has(def.type)) {
    throw new Error(`Cannot register card type ${def.type}: invalid or duplicate key`);
  }
  const problems = definitionProblems(def);
  if (problems.length > 0) {
    throw new Error(`Cannot register card type ${def.type}: invalid ${problems.join(", ")}`);
  }
  const remove = () => {
    if (types.get(def.type) !== def) return;
    types.delete(def.type);
    changed();
  };
  types.set(def.type, def);
  try {
    changed();
  } catch (error) {
    remove();
    throw new Error(`Cannot register card type ${def.type}: ${messageOf(error)}`, {
      cause: error,
    });
  }
  return remove;
}

function changed(): void {
  revision += 1;
  statusCache = new WeakMap();
  describeCache = new WeakMap();
  for (const listener of [...listeners]) listener();
}

export function getCardType(type: string): CardTypeDef | undefined {
  return types.get(type);
}

export function listCardTypes(): readonly CardTypeDef[] {
  return [...types.values()];
}

/** Called after every registration or removal. Returns unsubscribe. */
export function onCardTypesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Changes on every type registration or removal and on every function registration, removal or
 * policy change (core/functions.ts); summary caches compare it.
 */
export function cardTypesRevision(): number {
  return revision + functionsRevision();
}

/**
 * The clock summaries read (`SummaryEnv.now`, spec 04-facts-query §7): the system clock unless
 * replaced (tests, a host with its own time source). Returns the previous one.
 */
export function setSummaryClock(next: () => Date): () => Date {
  const previous = clock;
  clock = next;
  return previous;
}

/** The current summary time, ISO. */
export function summaryNow(): string {
  return clock().toISOString();
}

/** A card's data as its type reads it: function references evaluated (spec 02-card-types §2.5). */
export function readableData(def: CardTypeDef, data: unknown, now: string): unknown {
  return evaluate(data, { now, ...(def.functions ? { policy: def.functions } : {}) });
}

/**
 * The data `summarize` and `locked` see (spec 01-model §8): every private path removed, at every
 * grant, then function references evaluated.
 */
export function publicData(def: CardTypeDef, data: unknown, now: string): unknown {
  return readableData(def, stripPaths(data, def.privatePaths), now);
}

/** Whether cards of `type` are archive bins (spec 01-model §4, decision 159). */
export function isArchiveType(type: string): boolean {
  return types.get(type)?.archive === true;
}

/**
 * Whether `node`'s own type locks it now (spec 01-model §5): its `locked` on its public data and
 * `summary`; false for an unknown type, invalid data, no `locked` or a throw (logged).
 */
export function lockOf(node: CardNode, summary: Summary): boolean {
  const def = types.get(node.type);
  if (!def?.locked || !dataValid(def, node.data)) return false;
  try {
    return def.locked(publicData(def, node.data, summaryNow()), summary);
  } catch (error) {
    console.error(error);
    return false;
  }
}

/**
 * Whether `data` is valid for `def` (spec 02-card-types §2.1, §2.6): its `isValid`; for a type with
 * `fields` the data must be an object whose `fields` (when present) is an object, and `isValid`
 * sees it without `fields`.
 */
export function dataValid(def: CardTypeDef, data: unknown): boolean {
  if (!def.fields) return def.isValid(data);
  if (!isPlainObject(data)) return false;
  if (!Object.hasOwn(data, "fields")) return def.isValid(data);
  const { fields, ...rest } = data;
  return isPlainObject(fields) && def.isValid(rest);
}

/**
 * Whether cards of `type` are leaves (spec 02-card-types §2.4, decision 156); an unknown type is
 * not.
 */
export function isLeafType(type: string): boolean {
  return types.get(type)?.leaf === true;
}

export function cardTypeStatus(node: CardNode): CardTypeStatus {
  let status = statusCache.get(node);
  if (status === undefined) {
    const def = types.get(node.type);
    status = !def ? "unknown" : dataValid(def, node.data) ? "ok" : "invalid";
    statusCache.set(node, status);
  }
  return status;
}

/**
 * Whether cards of `type` show their outline number (spec 05-shell §4.1 `display.number`); unknown:
 * yes.
 */
export function showsNumber(type: string): boolean {
  return types.get(type)?.display?.number !== false;
}

/** Whether `parent` may hold `child` cards (spec 02-card-types §2.1 `acceptsChildren`). */
export function acceptsChild(parent: CardTypeDef, child: string): boolean {
  const { acceptsChildren } = parent;
  return (
    acceptsChildren === "any" || (acceptsChildren !== false && acceptsChildren.includes(child))
  );
}

/**
 * Whether a `child` card may live under a `parent` card by type (spec 02-card-types §2.1): the
 * parent accepts it and, for a registered child type, its `allowedParents` (if any) names the
 * parent's type. What Plus lists before the counts (spec 05-shell §4.2).
 */
export function fitsParent(parent: CardTypeDef, child: string): boolean {
  const allowed = types.get(child)?.allowedParents;
  return acceptsChild(parent, child) && (!allowed || allowed.includes(parent.type));
}

/**
 * The type's summary of `node`, or a status naming why there is none. Never throws. The type
 * reads its data with private paths removed (spec 01-model §8) and function references evaluated,
 * and function references in the facts it returns are evaluated too (spec 02-card-types §2.5),
 * under its own policy.
 */
export function summarizeCard(
  node: CardNode,
  children: readonly ChildSummary[],
  env: SummaryEnv = { now: summaryNow() },
): Summary {
  const def = types.get(node.type);
  if (!def) {
    return {
      text: `Unknown type ${node.type}`,
      status: { label: "Unknown type", tone: "warning" },
    };
  }
  if (!dataValid(def, node.data)) {
    return { text: "Invalid data", status: { label: "Invalid data", tone: "danger" } };
  }
  try {
    const options = { now: env.now, ...(def.functions ? { policy: def.functions } : {}) };
    const data = stripPaths(node.data, def.privatePaths);
    const summary = def.summarize(evaluate(data, options), children, env);
    if (!summary.facts) return summary;
    const facts = evaluate(summary.facts, options);
    return facts === summary.facts
      ? summary
      : { ...summary, facts: facts as NonNullable<Summary["facts"]> };
  } catch (error) {
    console.error(error);
    return { status: { label: "Summary failed", tone: "danger" } };
  }
}

/**
 * The type's whole `describe` text, cached per node; "" when it has none, the data is invalid or
 * it throws. Content search (spec 05-shell §7) reads all of it.
 */
export function describeText(node: CardNode): string {
  const current = cardTypesRevision();
  const cached = describeCache.get(node);
  if (cached?.revision === current) return cached.text;
  const def = types.get(node.type);
  let text: string;
  try {
    text =
      def?.describe && dataValid(def, node.data)
        ? def.describe(readableData(def, node.data, summaryNow()))
        : "";
  } catch (error) {
    console.error(error);
    text = "";
  }
  describeCache.set(node, { revision: current, text });
  return text;
}

/** The type's `describe` text, cut to 2KB UTF-8 (spec 08-assistant §3). */
export function describeCard(node: CardNode): string {
  const text = describeText(node);
  const bytes = new TextEncoder().encode(text);
  if (bytes.length <= MAX_DESCRIBE_BYTES) return text;
  return new TextDecoder().decode(bytes.slice(0, MAX_DESCRIBE_BYTES)).replace(/\uFFFD$/, "");
}
