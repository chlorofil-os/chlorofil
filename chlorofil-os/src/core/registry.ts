/**
 * Card-type registry (spec 02-card-types §2.1). Everything above `views` is pure data or pure
 * functions, so core computes summaries, validation and card actions without loading view code or a
 * framework.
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
 * How a thumbnail's child icons preview the children: the icon grid, compact rows (type icon and
 * title) or a compact table (title, type, last change).
 */
export const CHILD_PREVIEWS = ["icons", "list", "table"] as const;

export type ChildPreview = (typeof CHILD_PREVIEWS)[number];

/**
 * What a card shows when it is not focused (spec 02-card-types §3). A `Readonly<{…}>` alias, not an
 * interface, so it is assignable to `JsonValue` in tool results.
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
   * Any JSON per key: a `{ ref }` value is a reference, a `{ fn, args }` value is evaluated when
   * the summary is made (spec 04-facts-query §1.1).
   */
  readonly facts?: Readonly<Record<string, JsonValue>>;
  /**
   * ISO time: the summary is recomputed at the first tick at or after it, and the type's `onWake`
   * action runs (spec 04-facts-query §7).
   */
  readonly wakeAt?: string;
  /**
   * A short value the shell shows icon-size on the icon tile, thumbnail header, navigation-tree row
   * and switcher option (spec 02-card-types §2.7).
   */
  readonly badge?: { readonly value: string | number; readonly tone?: SummaryTone };
}>;

/**
 * A card's identity as views and tools see it. `CardMeta` is inferred from it, so it is JSON.
 * `childCount` excludes bin items.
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
 * What `summarize` gets besides data and children (spec 02-card-types §3): the evaluation time;
 * with `reads: ["refs"]` every card referenced from the card's data and facts, resolved; with
 * `reads: ["query"]` the matches of `queryOf(data)` in the read scope.
 */
export type SummaryEnv = Readonly<{
  now: string;
  refs?: ReadonlyMap<CardId, RefRead>;
  matches?: readonly ChildSummary[];
}>;

/** What a type's summary may read besides its children. */
export type SummaryRead = "refs" | "query";

/**
 * Whose subtree a type's views read: its own, its parent's, or the nearest ancestor's of a type
 * (none: its own).
 */
export type ReadScope = "subtree" | "parent" | { readonly ancestor: string };

/**
 * What `suggestTitle` sees: root..parent of the new card, its siblings, and its data when the add,
 * move or copy has any. `data` is not yet checked against the type: check it before reading it.
 */
export type NamingContext = Readonly<{
  ancestors: readonly PathEntry[];
  siblings: readonly CardMeta[];
  data?: unknown;
}>;

/**
 * `name`: a lucide icon in kebab-case ("file-text"); `svg`: inline markup on a 24×24 viewBox with
 * `stroke="currentColor"`, which the shell sanitises.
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
 * A suggested next step the full view renders as a button. Exactly one of `onClick` or `tool`:
 * `onClick` runs with the full view's context and returns the refusal of the `ctx` call it made, if
 * any, which the shell shows; `tool` is a registry call, for steps no `ctx` function takes, such as
 * a picker or an import.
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
 * Toolbar buttons and card-menu items a type may override. `share` covers every share entry: the
 * toolbar's Share button and the menu's Copy link; `history` the menu's History (decision 326);
 * `resize` the menu's Size and, with `never`, the tile's resize handle (decision 331).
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
  | "history"
  | "open"
  | "zoomOut"
  | "resize";

/**
 * A type's override of a control: `disable` keeps it visible with the reason while the card cannot
 * use it, `hide` removes it then, `never` removes it always.
 */
export type UnavailableControl = "hide" | "disable" | "never";

/**
 * Maps to a tile span (decision 213): `compact` 1×1, `regular` 1×2 (default), `wide` 2×2; also a
 * tile body's size class (`tileSizeClass`).
 */
export type ThumbnailSize = "compact" | "regular" | "wide";

/** The fixed rows of the Settings dialog (spec 05-shell §4.4), in their default order. */
export const SETTINGS_ROWS = ["uuid", "type", "number", "homePath", "childCount", "links"] as const;

export type SettingsRow = (typeof SETTINGS_ROWS)[number];

/**
 * Shell chrome a type leaves out: the outline number, the UUID with Copy card ID, and the
 * shell-rendered recommended actions (for a view that renders its own).
 */
export interface CardDisplay {
  readonly number?: false;
  readonly cardId?: false;
  readonly recommendedActions?: false;
}

/**
 * Refusal texts in the app's words. `cannotHold` is the parent type's text when it refuses a child
 * type; `invalidData` the child type's when its `isValid` fails; `cannotLiveIn` the child type's
 * when its `allowedParents` excludes the parent's type.
 */
export interface CardMessages {
  cannotHold?(child: CardTypeDef): string;
  readonly invalidData?: string;
  cannotLiveIn?(parent: CardTypeDef): string;
}

/**
 * A card-type action (spec 07-commands §6), registered as the tool `card.<type>.<name>` with
 * `cardId` added to `inputSchema`. `run` is pure and synchronous and gets `args` already validated;
 * returning the same `data` reference means no change. Write it with `cardAction` to type `args`
 * from the schema; a type stores its actions as `CardActionDef<D>`.
 */
export interface CardActionDef<D, S extends ObjectSchema = ObjectSchema> {
  readonly title: string;
  /** ≤ 500 characters. */
  readonly description: string;
  /** An object schema of the spec 07-commands §10 subset. */
  readonly inputSchema: S;
  readonly outputSchema?: JsonSchema;
  readonly annotations: ToolAnnotations;
  /**
   * Who may list and call the tool. Default: `ui`, `assistant` and `external`, plus `iframe` on a
   * type with `iframe` (its own frame, for its own card only).
   */
  readonly exposedTo?: readonly CallerKind[];
  /**
   * `false`: the action's changes write no audit entry and are not undoable on their own, e.g. the
   * assistant card saving its conversation. Default: logged.
   */
  readonly audited?: false;
  /** Runs on a locked card: the way to unlock it. */
  readonly whileLocked?: true;
  /**
   * The server-backed half of an async action (spec 07-commands §6.1): awaited before `run`, which
   * gets its JSON result as `loaded`. It never writes; `io.signal` aborts with the call.
   */
  load?(data: D, args: FromSchema<S>, io: ActionLoadIO): Promise<JsonValue>;
  run(
    data: D,
    args: FromSchema<S>,
    loaded?: JsonValue,
  ): { readonly data: D; readonly result: JsonValue };
}

/** What an async action's `load` gets beside the data and arguments. */
export interface ActionLoadIO {
  readonly cardId: CardId;
  readonly signal?: AbortSignal;
}

/**
 * Types `run`'s and `load`'s `args` from the action's own `inputSchema` (a `const` schema literal).
 * Arguments that do not fit the schema (an action dispatched without the registry) throw before
 * either runs, which the action's tool reports as `actionFailed`.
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
 * A card a batch action creates: auto-named without `title`, the type's default data without
 * `data`. Each passes the create checks of `workspace.card.create`.
 */
export interface NewCard {
  readonly parentId: CardId;
  readonly type: string;
  readonly title?: string;
  readonly data?: JsonValue;
}

/** One card a batch action runs over (function references in its data are kept). */
export interface BatchItem<D> {
  readonly id: CardId;
  readonly data: D;
}

/**
 * A batch card-type action (spec 07-commands §6.2), registered as `card.<type>.<name>` with
 * `cardIds` (1–500 cards of the type, in order) added to `inputSchema`. `run` is pure and
 * synchronous: it returns the new data by id (a card left out, or given its own data object, does
 * not change), the cards to create, and `result`. The call is one dispatch, one audit entry and one
 * undo step; any refusal refuses all of it.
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

export type AnyCardAction<D> = CardActionDef<D> | BatchActionDef<D>;

export function isBatchAction<D>(action: AnyCardAction<D>): action is BatchActionDef<D> {
  return (action as { readonly batch?: unknown }).batch === true;
}

/** `cardAction` for a batch action; sets `batch: true`, so the caller may leave it out. */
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
 * What a command entry's `when`, `icon` and `label` read: the data and summary of the card the
 * entry is shown for, or of its `from` card, and the id and type of the card it is shown for.
 */
export type CommandEntryRead<T> = (
  data: unknown,
  summary: Summary,
  card: { readonly id: CardId; readonly type: string },
) => T;

/**
 * One type-defined command entry (spec 02-card-types §2.7): a type's `action` on the card (`cardId`
 * filled; `label` defaults to the action's title) or any `tool` call, both as caller `ui`. `when`
 * hides it; its third argument lets an entry single out the root (`ROOT_ID`). `from` names a card
 * type whose first live card's data and summary `when`, `icon` and `label` read instead, the entry
 * hidden while there is none, so an entry can show another card's state, such as a play button that
 * turns to pause.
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

/** Where a type's entries show. */
export interface CommandEntries {
  readonly menu?: readonly CommandEntry[];
  readonly toolbar?: readonly CommandEntry[];
  readonly palette?: readonly CommandEntry[];
}

/** Entries for the cards of `types` (absent = every type). */
export interface AppCommands extends CommandEntries {
  readonly types?: readonly string[];
}

const appCommands = new Set<AppCommands>();

/**
 * Adds the app's command entries, listed after the type's own; returns the function that removes
 * them.
 */
export function registerCommands(entries: AppCommands): () => void {
  appCommands.add(entries);
  changed();
  return () => {
    if (appCommands.delete(entries)) changed();
  };
}

/** The entries of `place` for a card of `type`: its type's, then the app's. */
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
 * The `ui` call `entry` makes for `card`. An action gets `cardId` (`cardIds: [id]` for a batch
 * action) over the entry's `args`.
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

/** What a type's `onDelete` learns of a card deleted for good. */
export type DeletedCardInfo = Readonly<{
  id: string;
  type: string;
  title: string;
  /** Root..parent at the time of the delete. */
  path: readonly PathEntry[];
}>;

/**
 * A card type (spec 02-card-types §2.1). Functions use method syntax so a `CardTypeDef<NoteData>`
 * can be stored with the others; core calls them only with data that passed `isValid`. `controls`
 * overrides the default per control, where a control the type can never use is hidden and one
 * unavailable for now is disabled. `display`, `thumbnailSize`, `settingsRows` and `messages` absent
 * = the default chrome and wording.
 */
export interface CardTypeDef<D = unknown> {
  readonly type: string;
  readonly label: string;
  readonly icon: IconRef;
  defaultData(): D;
  isValid(data: unknown): data is D;
  /** Pure; resets fields a copy must not keep. Default: a structural clone. */
  copyData?(data: D): D;
  readonly acceptsChildren: false | "any" | readonly string[];
  /** What Plus creates; default "container". */
  readonly defaultChildType?: string;
  /**
   * The placement fields (spec 01-model §6): the parent types a card of this type may live under
   * (absent = any; the parent's `acceptsChildren` must allow it too), at most `maxChildren` direct
   * children, at most `maxPerParent` cards of this type under one parent, at most one card of a
   * `singleton` type. Counts exclude cards in trash. `addChild` stamps `defaultCapabilities` on a
   * new card.
   */
  readonly allowedParents?: readonly string[];
  readonly maxChildren?: number;
  readonly maxPerParent?: number;
  readonly singleton?: true;
  readonly defaultCapabilities?: Readonly<Partial<CardCapabilities>>;
  /**
   * An archive bin for its descendants (spec 01-model §4): `workspace.card.archive` puts a card
   * into its nearest ancestor of such a type, kept out of query, search and rollups, never purged.
   */
  readonly archive?: true;
  /**
   * Makes the card read-only to every caller while it returns true; pure, given the data (private
   * paths removed, function references evaluated) and the card's summary. `whileLocked` actions
   * still run.
   */
  locked?(data: D, summary: Summary): boolean;
  /** With `locked`: every descendant is locked while the card is. */
  readonly lockSubtree?: true;
  /**
   * Data visible only to a grant level (spec 01-model §8): JSON Pointers into `data`; the backend
   * strips them for lower grants, and `summarize`, `locked` and facts never see them.
   */
  readonly privatePaths?: readonly PrivatePath[];
  /**
   * A leaf type (spec 02-card-types §2.4; needs `acceptsChildren: false`): renders inside its
   * parent's full view and layout rows, never as a grid tile, a navigation-tree row, the stage card
   * or the dock; still a card for tools, audit, search and references.
   */
  readonly leaf?: true;
  /**
   * Runtime fields (spec 02-card-types §2.6): an object schema (spec 07-commands §10 subset) per
   * child type, applied to this card's children of that type when the child type sets `fields`.
   */
  fieldsFor?(data: D): Readonly<Record<string, ObjectSchema>>;
  /** How `ctx.mountChildIcons` previews this card's children in its thumbnail; default `icons`. */
  childPreview?(data: D): ChildPreview;
  /**
   * Cards of this type keep runtime field values in `data.fields`: core checks their data with
   * `isValid` without `fields`, and `fields` against the parent's schema.
   */
  readonly fields?: true;
  /** Card-menu, toolbar and palette entries bound to its actions. */
  readonly commands?: CommandEntries;
  /**
   * Pure and synchronous: the same data, children and `env` give the same summary. `data` arrives
   * with its function references evaluated.
   */
  summarize(data: D, children: readonly ChildSummary[], env: SummaryEnv): Summary;
  /**
   * The facts of this type's cards that a parent `container` rolls up (spec 04-facts-query §1.2): a
   * name is summed, `{ fact, op }` rolls up by `op`. Absent, every number fact is summed; list them
   * to keep a rank or a percentage out of the sum.
   */
  readonly rollupFacts?: readonly RollupFact[];
  /** `"refs"` gives `env.refs`; `"query"` gives `env.matches` of `queryOf`. */
  readonly reads?: readonly SummaryRead[];
  /** Its matches are `env.matches`; required with `reads: ["query"]`. */
  queryOf?(data: D): CardQuery;
  /**
   * An action of this type called with `{ now }` when the summary's `wakeAt` passes; once per
   * `wakeAt` value per client, so it must be idempotent.
   */
  readonly onWake?: string;
  /** Function names this type's values may call; deny wins. */
  readonly functions?: FunctionPolicy;
  /** Selected data exposed to descendants. */
  provideContext?(data: D): JsonValue;
  /** A new card's title while `autoTitle`. Default: "New <label>". */
  suggestTitle?(ctx: NamingContext): string;
  recommendedActions?(ctx: FullContext<D>): readonly RecommendedAction[];
  readonly actions?: Readonly<Record<string, AnyCardAction<D>>>;
  /** Model-readable text; cut to 2KB UTF-8. */
  describe?(data: D): string;
  readonly controls?: Readonly<Partial<Record<ControlAction, UnavailableControl>>>;
  readonly display?: CardDisplay;
  /** Legacy: `tileSpan` wins over it. Default `regular`. */
  readonly thumbnailSize?: ThumbnailSize;
  /**
   * The tile's default span in a grid; default the `thumbnailSize` mapping. `bp`: its span per
   * breakpoint.
   */
  readonly tileSpan?: TileSpanLayer;
  /** What the tile can be sized to: `min`, `max`, an `allowed` list. */
  readonly tileSpans?: TileSpanLimits;
  /** Default the first of `tileShapes`, else `rect`. */
  readonly tileShape?: TileShape;
  /** The shapes a card of this type can take; default its one `tileShape`. */
  readonly tileShapes?: readonly TileShape[];
  /** Whether a card of this type can be given another span; default true. */
  readonly resizable?: boolean;
  /** Fixed Settings rows, in order; default all. `[]` with `views.settings`: the view only. */
  readonly settingsRows?: readonly SettingsRow[];
  readonly messages?: CardMessages;
  /**
   * Runs once per card of a permanently deleted subtree, children first, after the delete
   * committed; never on a soft delete or a restore. A throw or a rejection is logged and announced;
   * the delete stands.
   */
  onDelete?(data: D, info: DeletedCardInfo): void | Promise<void>;
  /**
   * The blobs a card of this type holds (spec 06-persistence-sync §10); pure. A permanent delete
   * removes a blob once no card in the store holds it any more.
   */
  blobs?(data: D): readonly BlobInfo[];
  /**
   * The type is made from an uploaded file: the data of a new card holding `blob`, named `name`.
   * Plus uploads the file first (`ui.file.add`); `workspace.card.create` refuses the type without
   * `data` and while no blob store is advertised (`blobsUnavailable`).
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
   * Whose subtree the type's views read with `ctx.read` / `ctx.query` (spec 04-facts-query §3.1):
   * `"subtree"` (default) the card's own, `"parent"` its parent's, for a view placed beside the
   * cards it reads, `{ ancestor: type }` the nearest ancestor of that type's (none: its own).
   * Assistant types read their parent's.
   */
  readonly readScope?: ReadScope;
  readonly views: {
    /** Default: the shell renders icon, number and title. */
    readonly icon?: Lazy<CardView<IconContext>>;
    readonly thumbnail: Lazy<CardView<ThumbnailContext>>;
    readonly full: Lazy<CardView<FullContext<D>>>;
    /** Mounted inside the Settings dialog. */
    readonly settings?: Lazy<CardView<FullContext<D>>>;
  };
}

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
 * How a container rolls up one fact over its children: `sum` adds numbers; `min` / `max` keep the
 * least or greatest number or string.
 */
export type RollupOp = "sum" | "min" | "max";

/** A fact name (summed), or a fact and its op. */
export type RollupFact = string | { readonly fact: string; readonly op: RollupOp };

const ROLLUP_OPS: readonly RollupOp[] = ["sum", "min", "max"];

export function rollupEntry(entry: RollupFact): { readonly fact: string; readonly op: RollupOp } {
  return typeof entry === "string" ? { fact: entry, op: "sum" } : entry;
}

const isRollupFact = (entry: unknown): boolean =>
  typeof entry === "string" ||
  (isPlainObject(entry) &&
    typeof entry["fact"] === "string" &&
    ROLLUP_OPS.some((op) => op === entry["op"]));

/**
 * Also refuses an op other than the one a registered type gives the fact, since one fact rolls up
 * one way at every depth.
 */
function rollupProblems(type: string, value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(isRollupFact)) return ["rollupFacts"];
  return (value as readonly RollupFact[]).map(rollupEntry).flatMap(({ fact, op }) => {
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
}

/** The op the registered types give `fact`; `sum` when none names it. */
export function rollupOpOf(fact: string): RollupOp {
  for (const def of types.values()) {
    for (const entry of def.rollupFacts ?? []) {
      const { fact: name, op } = rollupEntry(entry);
      if (name === fact) return op;
    }
  }
  return "sum";
}

export function actionToolName(type: string, action: string): string {
  return `card.${type}.${action}`;
}

/** The labels of the checks that failed. */
const failed = (checks: readonly (readonly [passed: boolean, label: string])[]): string[] =>
  checks.flatMap(([passed, label]) => (passed ? [] : [label]));

const isFlag = (value: unknown): boolean => value === undefined || value === true;

const isHook = (value: unknown): boolean => value === undefined || typeof value === "function";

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

function lifecycleProblems(d: Readonly<Record<string, unknown>>): string[] {
  const actions = d["actions"];
  const flagsOk =
    !isPlainObject(actions) ||
    Object.values(actions).every((a) => !isPlainObject(a) || isFlag(a["whileLocked"]));
  return failed([
    [isFlag(d["archive"]), "archive"],
    [isHook(d["locked"]), "locked"],
    [
      d["lockSubtree"] === undefined ||
        (d["lockSubtree"] === true && typeof d["locked"] === "function"),
      "lockSubtree (needs locked)",
    ],
    [d["privatePaths"] === undefined || isPrivatePaths(d["privatePaths"]), "privatePaths"],
    [flagsOk, "whileLocked"],
  ]);
}

function loadProblems(actions: unknown): string[] {
  if (!isPlainObject(actions)) return [];
  return Object.entries(actions).flatMap(([name, action]) => {
    if (!isPlainObject(action) || action["load"] === undefined) return [];
    return typeof action["load"] === "function" && action["batch"] !== true
      ? []
      : [`actions.${name}.load (a function, single-card actions only)`];
  });
}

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
    ...failed([
      [readsOk, "reads"],
      [queryOk, "queryOf (reads query)"],
      [wakeOk, "onWake (not an action of the type)"],
      [fnsOk, "functions"],
    ]),
    ...rollupProblems(String(d["type"]), d["rollupFacts"]),
    ...loadProblems(actions),
  ];
}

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
  return failed([
    [leafOk, "leaf (needs acceptsChildren: false)"],
    [isFlag(d["fields"]), "fields"],
    [isHook(d["fieldsFor"]), "fieldsFor"],
    [isHook(d["childPreview"]), "childPreview"],
    [commandsOk, "commands"],
  ]);
}

/**
 * What is wrong with a definition. Checked at registration because a definition may come from a
 * plugin rather than typed first-party code.
 */
function definitionProblems<D>(def: CardTypeDef<D>): string[] {
  const d: Readonly<Record<string, unknown>> = def as unknown as Record<string, unknown>;
  const icon = d["icon"];
  const accepts = d["acceptsChildren"];
  const views = d["views"];
  const caps = d["defaultCapabilities"];
  const pure = ["defaultData", "isValid", "summarize"].filter(
    (key) => typeof d[key] !== "function",
  );
  const problems = [
    ...failed([
      [typeof d["label"] === "string" && d["label"].trim() !== "", "label"],
      [
        isPlainObject(icon) &&
          (typeof icon["name"] === "string" || typeof icon["svg"] === "string"),
        "icon",
      ],
      [
        accepts === false || accepts === "any" || (Array.isArray(accepts) && isNames(accepts)),
        "acceptsChildren",
      ],
      [isNames(d["allowedParents"]), "allowedParents"],
      [isCount(d["maxChildren"]), "maxChildren"],
      [isCount(d["maxPerParent"]), "maxPerParent"],
      [isFlag(d["singleton"]), "singleton"],
      [isReadScope(d["readScope"]), "readScope"],
    ]),
    ...readProblems(d),
    ...contributionProblems(d),
    ...lifecycleProblems(d),
    ...typeTileProblems(d),
    ...failed([
      [
        caps === undefined ||
          (isPlainObject(caps) &&
            Object.entries(caps).every(
              ([k, v]) => CAPABILITY_KEYS.some((key) => key === k) && typeof v === "boolean",
            )),
        "defaultCapabilities",
      ],
      [
        isPlainObject(views) && isView(views["thumbnail"]) && isView(views["full"]),
        "views.thumbnail and views.full",
      ],
    ]),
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
 * Adds a type and announces it; the command registry then registers its actions as tools with its
 * own name and schema checks. If that throws, the type is removed again and the error rethrown.
 * Throws on an invalid or duplicate key and on an invalid definition. Returns the function that
 * removes the type. Only first-party build-time modules register in-realm definitions (spec
 * 02-card-types §5.6); third-party types are `iframeCardType()`s.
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
 * Changes on every type or function registration, removal or policy change; summary caches compare
 * it.
 */
export function cardTypesRevision(): number {
  return revision + functionsRevision();
}

/**
 * Replaces the clock summaries read (tests, a host with its own time source); returns the previous
 * one.
 */
export function setSummaryClock(next: () => Date): () => Date {
  const previous = clock;
  clock = next;
  return previous;
}

export function summaryNow(): string {
  return clock().toISOString();
}

/**
 * A card's data as its type's functions get it: every private path removed, at every grant (spec
 * 01-model §8), then function references evaluated.
 */
export function publicData(def: CardTypeDef, data: unknown, now: string): unknown {
  return evaluate(stripPaths(data, def.privatePaths), { now, policy: def.functions });
}

/**
 * What `read` makes of `node`'s type and public data; `fallback` for an unknown type, one without
 * `member`, invalid data and after a throw (logged).
 */
export function callType<T>(
  node: CardNode,
  member: keyof CardTypeDef,
  read: (def: CardTypeDef, data: unknown) => T,
  fallback: T,
): T {
  const def = types.get(node.type);
  if (!def?.[member] || cardTypeStatus(node) !== "ok") return fallback;
  try {
    return read(def, publicData(def, node.data, summaryNow()));
  } catch (error) {
    console.error(error);
    return fallback;
  }
}

export function isArchiveType(type: string): boolean {
  return types.get(type)?.archive === true;
}

/** Whether `node`'s own type locks it now; false when that cannot be told. */
export function lockOf(node: CardNode, summary: Summary): boolean {
  return callType(node, "locked", (def, data) => def.locked?.(data, summary) ?? false, false);
}

/**
 * Whether `data` is valid for `def`. With `fields`, the data must be an object whose `fields` (when
 * present) is an object, and `isValid` sees it without `fields`.
 */
export function dataValid(def: CardTypeDef, data: unknown): boolean {
  if (!def.fields) return def.isValid(data);
  if (!isPlainObject(data)) return false;
  if (!Object.hasOwn(data, "fields")) return def.isValid(data);
  const { fields, ...rest } = data;
  return isPlainObject(fields) && def.isValid(rest);
}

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

export function showsNumber(type: string): boolean {
  return types.get(type)?.display?.number !== false;
}

export function acceptsChild(parent: CardTypeDef, child: string): boolean {
  const { acceptsChildren } = parent;
  return (
    acceptsChildren === "any" || (acceptsChildren !== false && acceptsChildren.includes(child))
  );
}

/**
 * Whether a `child` card may live under a `parent` card by type alone; counts are checked apart.
 */
export function fitsParent(parent: CardTypeDef, child: string): boolean {
  const allowed = types.get(child)?.allowedParents;
  return acceptsChild(parent, child) && (!allowed || allowed.includes(parent.type));
}

/**
 * The type's summary of `node`, or a status naming why there is none; never throws. Function
 * references in the facts it returns are evaluated too, under the type's own policy.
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
    const summary = def.summarize(publicData(def, node.data, env.now), children, env);
    if (!summary.facts) return summary;
    const facts = evaluate(summary.facts, { now: env.now, policy: def.functions });
    return facts === summary.facts
      ? summary
      : { ...summary, facts: facts as NonNullable<Summary["facts"]> };
  } catch (error) {
    console.error(error);
    return { status: { label: "Summary failed", tone: "danger" } };
  }
}

/**
 * The type's whole `describe` text, cached per node; "" when there is none. Content search reads
 * all of it.
 */
export function describeText(node: CardNode): string {
  const current = cardTypesRevision();
  const cached = describeCache.get(node);
  if (cached?.revision === current) return cached.text;
  const text = callType(node, "describe", (def, data) => def.describe?.(data) ?? "", "");
  describeCache.set(node, { revision: current, text });
  return text;
}

/** The `describe` text cut to 2KB UTF-8, for the assistant. */
export function describeCard(node: CardNode): string {
  const text = describeText(node);
  const bytes = new TextEncoder().encode(text);
  if (bytes.length <= MAX_DESCRIBE_BYTES) return text;
  return new TextDecoder().decode(bytes.slice(0, MAX_DESCRIBE_BYTES)).replace(/\uFFFD$/, "");
}
