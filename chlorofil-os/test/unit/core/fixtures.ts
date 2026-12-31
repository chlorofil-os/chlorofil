/**
 * Shared setup for the core unit tests (plan decision 109): card types registered through the
 * public `registerCardType` (spec 02-card-types §2.1), and workspace states built only by reducer
 * actions (spec 01-model §3), as the shell's tools build them. A test file that needs the types
 * calls `registerTestTypes()` at its top level, before its `describe` blocks build states; Vitest
 * isolates the registry per file.
 */
import { vi } from "vitest";
import { type AuditLog, createAuditLog } from "@/core/audit";
import type { BlobStore } from "@/core/blobs";
import type { CommandRegistry, RegistryOptions } from "@/core/commandTypes";
import { createCommandRegistry } from "@/core/commands";
import { batchAction, cardAction, type CardTypeDef, registerCardType } from "@/core/registry";
import { createStore } from "@/core/store";
import { registerCardTypeTools } from "@/core/tools/cards";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import {
  type CardId,
  type CardNode,
  DOCK_TYPE,
  type Stamp,
  TRASH_TYPE,
  type WorkspaceState,
} from "@/core/model";
import { selectNode } from "@/core/selectors";
import { isTrashData, type TrashData } from "@/core/trash";
import { initialState, reducer, type WorkspaceAction, type WorkspaceStore } from "@/core/workspace";

/** Data of every test type but `note` and `trash`. */
export type Bag = Readonly<Record<string, unknown>>;

/** `note` data. */
export interface NoteData {
  readonly text: string;
}

const isBag = (data: unknown): data is Bag =>
  typeof data === "object" && data !== null && !Array.isArray(data);

const isNote = (data: unknown): data is NoteData => isBag(data) && typeof data["text"] === "string";

/** A view that renders nothing: the reducer and rules never mount one. */
export const VIEW = {
  mount: () => ({ update: () => undefined, unmount: () => undefined }),
};

/** A `Bag` type that accepts any child, with `fields` on top. */
function bagType(type: string, fields: Partial<CardTypeDef<Bag>> = {}): CardTypeDef<Bag> {
  return {
    type,
    label: type,
    icon: { name: "folder" },
    defaultData: () => ({}),
    isValid: isBag,
    acceptsChildren: "any",
    summarize: () => ({}),
    views: { thumbnail: VIEW, full: VIEW },
    ...fields,
  };
}

/** `note.append`: appends `text` to the note (spec 07-commands §6). */
const append = cardAction({
  title: "Append",
  description: "Appends text.",
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  run: (data: NoteData, { text }) => ({ data: { text: data.text + text }, result: null }),
});

/** A leaf with `{ text }`, titled "Note". */
const noteType: CardTypeDef<NoteData> = {
  type: "note",
  label: "Note",
  icon: { name: "file-text" },
  defaultData: () => ({ text: "" }),
  isValid: isNote,
  acceptsChildren: false,
  summarize: (data) => ({ text: data.text }),
  suggestTitle: () => "Note",
  actions: { append },
  views: { thumbnail: VIEW, full: VIEW },
};

/** `entry` data: a count `n`, and its runtime fields (spec 02-card-types §2.6). */
export interface EntryData {
  readonly n: number;
  readonly fields?: Readonly<Record<string, unknown>>;
}

const isEntry = (data: unknown): data is EntryData =>
  isBag(data) && typeof data["n"] === "number" && Object.keys(data).every((k) => k === "n");

/** `entry.tick`: adds 1 to `n`; refuses past 9. */
const tick = cardAction({
  title: "Tick",
  description: "Adds one.",
  inputSchema: { type: "object", properties: {} },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  run: (data: EntryData) => {
    if (data.n >= 9) throw new Error("Too many");
    return { data: { ...data, n: data.n + 1 }, result: data.n + 1 };
  },
});

/**
 * `entry.bump` (batch, spec 07-commands §6.2): adds `by` to every card's `n`, refuses when one
 * would pass 9, and with `copyTo` creates one `entry` there per card.
 */
const bump = batchAction({
  title: "Bump",
  description: "Adds to every card.",
  inputSchema: {
    type: "object",
    properties: { by: { type: "integer" }, copyTo: { type: "string" } },
    required: ["by"],
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  batch: true,
  run: (items: readonly { id: string; data: EntryData }[], { by, copyTo }) => {
    if (items.some((i) => i.data.n + by > 9)) throw new Error("Too many");
    return {
      data: Object.fromEntries(items.map((i) => [i.id, { ...i.data, n: i.data.n + by }])),
      create: copyTo
        ? items.map((i) => ({ parentId: copyTo, type: "entry", data: { n: i.data.n } }))
        : [],
      result: items.length,
    };
  },
});

/**
 * A leaf type (decision 156) keeping runtime fields (decision 166), with a single and a batch
 * action and its own command entries (decision 161).
 */
const entryType: CardTypeDef<EntryData> = {
  type: "entry",
  label: "Entry",
  icon: { name: "file-text" },
  defaultData: () => ({ n: 0 }),
  isValid: isEntry,
  acceptsChildren: false,
  leaf: true,
  fields: true,
  summarize: (data) => ({ facts: { n: data.n }, badge: { value: data.n } }),
  actions: { tick, bump },
  commands: { menu: [{ action: "tick" }], toolbar: [{ action: "tick", label: "Tick it" }] },
  views: { thumbnail: VIEW, full: VIEW },
};

/** The field schema `form` gives its `entry` children (spec 02-card-types §2.6). */
export const ENTRY_FIELDS = {
  type: "object",
  properties: {
    status: { type: "string", enum: ["open", "done"] },
    points: { type: "integer", minimum: 0 },
  },
  additionalProperties: false,
} as const;

const NO_ARGS = { type: "object", properties: {} } as const;
const WRITES = { readOnlyHint: false, destructiveHint: false, idempotentHint: true } as const;

/** `project.close`: sets `closed`, which locks the project and its subtree. */
const close = cardAction({
  title: "Close",
  description: "Closes the project.",
  inputSchema: NO_ARGS,
  annotations: WRITES,
  run: (data: Bag) => ({ data: { ...data, closed: true }, result: null }),
});

/** `project.reopen` (`whileLocked`, spec 01-model §5): clears `closed`, the way to unlock. */
const reopen = cardAction({
  title: "Reopen",
  description: "Reopens the project.",
  inputSchema: NO_ARGS,
  annotations: WRITES,
  whileLocked: true,
  run: (data: Bag) => ({ data: { ...data, closed: false }, result: null }),
});

/**
 * `project` (decisions 158, 159, 165): an archive bin (`archive: true`) locked with its subtree
 * while `closed`; `/secret` is visible to owners only, and its summary tells whether it saw it.
 */
const projectType = bagType("project", {
  label: "Project",
  archive: true,
  locked: (data) => data["closed"] === true,
  lockSubtree: true,
  privatePaths: [{ path: "/secret", level: "owner" }],
  summarize: (data) => ({
    facts: { closed: data["closed"] === true, sawSecret: data["secret"] !== undefined },
  }),
  actions: { close, reopen },
});

/** The core trash type (spec 02-card-types §4) without its views. */
const trashType: CardTypeDef<TrashData> = {
  type: TRASH_TYPE,
  label: "Trash",
  icon: { name: "trash-2" },
  defaultData: () => ({ retentionDays: 30 }),
  isValid: isTrashData,
  acceptsChildren: "any",
  suggestTitle: () => "Trash",
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
};

/**
 * `container` ("Card <k>" by sibling count, like the built-in one), then one type per placement
 * field (spec 01-model §6): `inbox` holds only notes and slips, `slip` lives only in an
 * inbox, `pair` holds two cards, `solo` is a singleton, `stamp` at most one per parent; and one
 * per capability: `fixed` (`canMove` off), `tethered` (`canMoveOut` off), `closed`
 * (`canAddChildren` off), `locked` (`canMoveChildren` off), `keeper` (`canMoveChildrenOut` off),
 * `sealed` (`canCopy` off), `still` (`canResize` off); `kept` with `controls.delete: "never"`;
 * `form` giving its `entry` children runtime fields (`ENTRY_FIELDS`); `latch`, locked (alone,
 * not its subtree) while its data's `shut` is true (decision 158).
 */
const BAG_TYPES: readonly CardTypeDef<Bag>[] = [
  bagType("container", {
    label: "Card",
    suggestTitle: ({ siblings }) =>
      `Card ${siblings.filter((s) => s.type === "container").length + 1}`,
  }),
  bagType("inbox", { label: "Inbox", acceptsChildren: ["note", "slip"] }),
  bagType("slip", { label: "Slip", acceptsChildren: false, allowedParents: ["inbox"] }),
  bagType("pair", { label: "Pair", maxChildren: 2 }),
  bagType("solo", { label: "Solo", singleton: true }),
  bagType("stamp", { label: "Stamp", maxPerParent: 1 }),
  bagType("fixed", { label: "Fixed", defaultCapabilities: { canMove: false } }),
  bagType("tethered", { label: "Tethered", defaultCapabilities: { canMoveOut: false } }),
  bagType("closed", { label: "Closed", defaultCapabilities: { canAddChildren: false } }),
  bagType("locked", { label: "Locked", defaultCapabilities: { canMoveChildren: false } }),
  bagType("keeper", { label: "Keeper", defaultCapabilities: { canMoveChildrenOut: false } }),
  bagType("sealed", { label: "Sealed", defaultCapabilities: { canCopy: false } }),
  bagType("still", { label: "Still", defaultCapabilities: { canResize: false } }),
  bagType("kept", { label: "Kept", controls: { delete: "never" } }),
  bagType("form", { label: "Form", fieldsFor: () => ({ entry: ENTRY_FIELDS }) }),
  bagType("latch", { label: "Latch", locked: (data) => data["shut"] === true }),
];

/**
 * A stand-in for the built-in `dock` type (src/builtins/dock.ts), which the dock tools need
 * (decision 323): registered by the tests that dock through them. Returns its removal.
 */
export function registerDockType(): () => void {
  return registerCardType(
    bagType(DOCK_TYPE, {
      label: "Dock",
      acceptsChildren: ["link"],
      defaultCapabilities: {
        canMoveOut: false,
        canMoveChildrenOut: false,
        canCopy: false,
        canAddChildren: false,
      },
    }),
  );
}

/** Registers the test types; returns the function that removes them. */
export function registerTestTypes(): () => void {
  const offs = [
    registerCardType(noteType),
    registerCardType(trashType),
    registerCardType(entryType),
    registerCardType(projectType),
    ...BAG_TYPES.map((def) => registerCardType(def)),
  ];
  return () => {
    for (const off of offs) off();
  };
}

/** The meta stamp test actions carry (decision 150). */
export const STAMP: Stamp = { at: "2026-10-01T00:00:00.000Z", by: "tester" };

/** A stamp at `at` by `by` (default "tester"). */
export function stampAt(at: string, by = "tester"): Stamp {
  return { at, by };
}

/** `state` after `actions`, in order, through the reducer. */
export function apply(state: WorkspaceState, ...actions: WorkspaceAction[]): WorkspaceState {
  return actions.reduce(reducer, state);
}

/** One `addChild` per `[id, parentId, cardType?]`, from the initial state. */
export function build(...cards: (readonly [CardId, CardId, string?])[]): WorkspaceState {
  return apply(
    initialState,
    ...cards.map(
      ([id, parentId, cardType]): WorkspaceAction => ({
        type: "addChild",
        id,
        parentId,
        ...(cardType === undefined ? {} : { cardType }),
        stamp: STAMP,
      }),
    ),
  );
}

/** Card `id` of `state`; throws when it is missing, so a test reads it without a guard. */
export function card(state: WorkspaceState, id: CardId): CardNode {
  const node = selectNode(state.tree, id);
  if (!node) throw new Error(`no card ${id}`);
  return node;
}

/** The child ids of card `id`, in order. */
export function childIds(state: WorkspaceState, id: CardId): CardId[] {
  return card(state, id).children.map((c) => c.id);
}

/** An in-memory `Storage` for `vi.stubGlobal("localStorage", …)` (Node has no localStorage). */
export function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

/**
 * The page the save loop and the device prefs listen to, as no-ops, with an empty `localStorage`
 * (Node has no DOM); a file that calls it unstubs its globals after each test.
 */
export function stubPage(): void {
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  vi.stubGlobal("window", target);
  vi.stubGlobal("localStorage", memoryStorage());
}

/** A store, audit log and registry with the workspace tools and the card-type tools. */
export interface Harness {
  readonly store: WorkspaceStore;
  readonly audit: AuditLog;
  readonly registry: CommandRegistry;
}

/** The workspace tools on `registry`, with no link copying and no host history. */
export function registerTools(
  registry: CommandRegistry,
  audit: AuditLog,
  blobs?: () => BlobStore | undefined,
): void {
  registerWorkspaceTools(registry, {
    audit,
    copyLink: () => Promise.resolve({ url: "", copied: false }),
    history: {
      back: () => undefined,
      forward: () => undefined,
      canGoBack: () => false,
      canGoForward: () => false,
    },
    ...(blobs ? { blobs } : {}),
  });
}

/**
 * The tools over `state` (spec 07-commands), as a shell registers them, on a fixed clock; `blobs`
 * the backend's blob store (decision 164), none by default; the registry's `options` win.
 */
export function harness(
  state: WorkspaceState,
  {
    blobs,
    ...options
  }: Omit<RegistryOptions, "audit"> & { blobs?: () => BlobStore | undefined } = {},
): Harness {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  let ids = 0;
  const registry = createCommandRegistry(store, {
    now: () => new Date("2026-10-11T08:00:00.000Z"),
    newId: () => `id-${String((ids += 1))}`,
    ...options,
    audit,
  });
  registerTools(registry, audit, blobs);
  registerCardTypeTools(registry);
  return { store, audit, registry };
}
