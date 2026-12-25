/**
 * Shape validation of a stored workspace (spec 06-persistence-sync §1.1). Pure: run on load and on
 * every external state delivered by a storage adapter. A payload either has the current shape or is
 * invalid (0.x: no migrations). Strict: every required field must be present with its type; nothing
 * is defaulted (a card without `type` or `data` is invalid, spec 06-persistence-sync §2.1), except
 * a card's meta stamps (decision 150): a card written without them (a hand-written seed, fixture or
 * import) reads as `UNSTAMPED`, and a stamp of the wrong kind is invalid. Nodes and UI state are
 * rebuilt from the known fields only, so unknown fields are dropped, never carried along. Card
 * `data` is checked per type when rendered (spec 02-card-types §2.1), never here, so the result
 * does not depend on which types are registered.
 */
import {
  CAPABILITY_KEYS,
  clampDockHeight,
  clampDockWidth,
  clampPanelWidth,
  type CardCapabilities,
  type CardId,
  type CardNode,
  type CardStamps,
  MAX_RECENT,
  PANEL_SECTIONS,
  type PanelSection,
  ROOT_ID,
  TRASH_TYPE,
  type BinnedInfo,
  type UiState,
  UNSTAMPED,
  type WorkspaceState,
  DEBUG_MODES,
  isDebugMode,
} from "./model";
import { isApprovalKey } from "./callerPolicy";
import { isPlainObject } from "./jsonSchema";
import { parseTileSpan, type TileOverride } from "./tiles";
import { repairUi } from "./workspace";

export type ParseResult = { ok: true; state: WorkspaceState } | { ok: false; error: string };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isSectionArray(value: unknown): value is PanelSection[] {
  return Array.isArray(value) && value.every((item) => PANEL_SECTIONS.some((s) => s === item));
}

/**
 * `type`, `data` and `autoTitle` of a stored card or snapshot, or the first one missing or of the
 * wrong kind. `data` is only required to be present: whether it is valid for its type, or the type
 * is registered at all, is decided when the card is rendered (spec 02-card-types §2.1).
 */
export function cardFields(
  raw: Readonly<Record<string, unknown>>,
): ({ type: string; data: unknown; autoTitle: boolean } & CardStamps) | string {
  const { type, autoTitle } = raw;
  if (typeof type !== "string" || !type) return "has no type";
  if (typeof autoTitle !== "boolean") return "has no boolean autoTitle";
  if (!Object.hasOwn(raw, "data")) return "has no data";
  const stamps = parseStamps(raw);
  if (typeof stamps === "string") return stamps;
  return { type, data: raw["data"], autoTitle, ...stamps };
}

/**
 * A card's meta stamps (spec 01-model §1.2, decision 150): `createdAt` / `updatedAt` ISO times,
 * `createdBy` / `updatedBy` strings; an absent one reads as `UNSTAMPED`'s. Returns why one is
 * invalid.
 */
export function parseStamps(raw: Readonly<Record<string, unknown>>): CardStamps | string {
  const time = (key: string): string | undefined => {
    const value = raw[key];
    if (value === undefined) return UNSTAMPED.at;
    return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : undefined;
  };
  const who = (key: string): string | undefined => {
    const value = raw[key];
    if (value === undefined) return UNSTAMPED.by;
    return typeof value === "string" ? value : undefined;
  };
  const createdAt = time("createdAt");
  const updatedAt = time("updatedAt");
  const createdBy = who("createdBy");
  const updatedBy = who("updatedBy");
  if (createdAt === undefined || updatedAt === undefined)
    return "has a stamp that is not an ISO time";
  if (createdBy === undefined || updatedBy === undefined)
    return "has a stamp principal that is not a string";
  return { createdAt, createdBy, updatedAt, updatedBy };
}

/**
 * A stored card's or snapshot's capabilities (spec 01-model §1): an object whose known flags, where
 * present, are booleans; unknown fields are dropped. Returns the flags, or why they are invalid.
 */
export function parseCapabilities(raw: unknown): Partial<CardCapabilities> | string {
  if (!isPlainObject(raw)) return "has no capabilities object";
  const caps: Partial<CardCapabilities> = {};
  for (const key of CAPABILITY_KEYS) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== "boolean") return `capability ${key} is not a boolean`;
    caps[key] = value;
  }
  return caps;
}

/**
 * A stored `binned` (spec 06-persistence-sync §2.2): `{ bin: "trash" | "archive", from: string,
 * index: integer ≥ 0, at: ISO time }`, or why it is invalid. Unknown fields are dropped.
 */
export function parseBinned(raw: unknown): BinnedInfo | string {
  if (!isPlainObject(raw)) return "binned is not an object";
  const { bin, from, index, at } = raw;
  if (bin !== "trash" && bin !== "archive") return "binned has no bin";
  if (typeof from !== "string" || !from) return "binned has no from";
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) {
    return "binned has no index";
  }
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return "binned has no ISO time";
  return { bin, from, index, at };
}

/** Each id once, in its first position (spec 01-model §3 invariant). */
function once<T>(ids: readonly T[]): T[] {
  return ids.filter((id, i) => ids.indexOf(id) === i);
}

/**
 * Validates a parsed payload; never throws. The UI state is then repaired as an action's would be
 * (the reducer's `repairUi`): ids that name no card or a binned card are pruned, a focus in a
 * bin or gone falls back, a docked card that is the focus or not dockable is dropped (spec 01-model
 * §3, spec 05-shell §1.4).
 */
export function parseWorkspace(raw: unknown): ParseResult {
  if (!isPlainObject(raw)) return { ok: false, error: "payload is not an object" };
  const tree = validateTree(raw["tree"], new Set());
  if (typeof tree === "string") return { ok: false, error: tree };
  const ui = validateUi(raw["ui"]);
  if (typeof ui === "string") return { ok: false, error: ui };
  return { ok: true, state: { tree, ui: repairUi(ui, tree, tree, ui.focusId) } };
}

/**
 * A tree (an export file's, spec 06-persistence-sync §3) checked as on load: every node complete,
 * ids unique, the root `"root"`. Returns the tree rebuilt from known fields, or the first
 * validation error.
 */
export function parseTree(raw: unknown): CardNode | string {
  return validateTree(raw, new Set());
}

/**
 * Returns the tree, or the first validation error. Collects every id into `seen`. A `tile` is a
 * span of integers 1–6 (decision 214). At most one
 * trash card; `binned` with bin `"trash"` on exactly its direct children, with bin `"archive"`
 * only on a child of another card (spec 06-persistence-sync §2.2; whether that card's type keeps
 * an archive is a registry matter, not a load check).
 */
function validateTree(tree: unknown, seen: Set<CardId>): CardNode | string {
  if (!isPlainObject(tree)) return "tree is missing";
  const rootId = tree["id"];
  if (rootId !== ROOT_ID) return `root id is ${JSON.stringify(rootId)}, expected "root"`;
  let trashes = 0;
  const check = (node: unknown, inTrashCard = false): CardNode | string => {
    if (!isPlainObject(node)) return "a node is not an object";
    const { id, title, capabilities, children } = node;
    if (typeof id !== "string" || !id) return "a node has no id";
    if (seen.has(id)) return `duplicate id ${id}`;
    seen.add(id);
    if (typeof title !== "string") return `node ${id} has no string title`;
    const fields = cardFields(node);
    if (typeof fields === "string") return `node ${id}: ${fields}`;
    const caps = parseCapabilities(capabilities);
    if (typeof caps === "string") return `node ${id} ${caps}`;
    if (!Array.isArray(children)) return `node ${id} has no children array`;
    let tile: TileOverride | undefined;
    if (node["tile"] !== undefined) {
      const parsed = parseTileSpan(node["tile"]);
      if (typeof parsed === "string") return `node ${id}: ${parsed}`;
      tile = parsed;
    }
    const isTrash = fields.type === TRASH_TYPE;
    if (isTrash && ++trashes > 1) return "more than one trash card";
    let binned: BinnedInfo | undefined;
    if (node["binned"] !== undefined || inTrashCard) {
      const parsed = parseBinned(node["binned"]);
      if (typeof parsed === "string") return `node ${id}: ${parsed}`;
      if ((parsed.bin === "trash") !== inTrashCard) {
        return `node ${id} has bin ${parsed.bin} but is ${inTrashCard ? "" : "not "}a direct child of the trash card`;
      }
      if (parsed.bin === "archive" && id === ROOT_ID) return "the root cannot be archived";
      binned = parsed;
    }
    const checked: CardNode[] = [];
    for (const child of children) {
      const result = check(child, isTrash);
      if (typeof result === "string") return result;
      checked.push(result);
    }
    return {
      id,
      title,
      ...fields,
      capabilities: caps,
      children: checked,
      ...(tile ? { tile } : {}),
      ...(binned ? { binned } : {}),
    };
  };
  return check(tree);
}

/**
 * Returns the UI state, or the first validation error; `parseWorkspace` then prunes it against
 * the tree. Lists keep each id once, Recent at most `MAX_RECENT`. Rows are not re-expanded
 * around focus: a row the user collapsed stays collapsed after reload (spec 05-shell §2.3). Unset
 * optional fields stay absent (unset = layout defaults, spec 05-shell §1.2).
 */
function validateUi(ui: unknown): UiState | string {
  if (!isPlainObject(ui)) return "ui is missing";
  const { focusId, expandedRows, recent, pinned, collapsedSections, theme } = ui;
  const { panelVisible, shellLayout, dismissedActions, dockedCardId, dockWidth, singleKeys } = ui;
  const { panelWidth, dockHeight, debugModes, toolApprovals, bottomDockedCardId } = ui;
  if (typeof focusId !== "string") return "ui.focusId is not a string";
  if (!isStringArray(expandedRows)) return "ui.expandedRows is not a string array";
  if (!isStringArray(recent)) return "ui.recent is not a string array";
  if (!isStringArray(pinned)) return "ui.pinned is not a string array";
  if (collapsedSections !== undefined && !isSectionArray(collapsedSections)) {
    return "ui.collapsedSections is not an array of panel sections";
  }
  if (dismissedActions !== undefined && !isStringArray(dismissedActions)) {
    return "ui.dismissedActions is not a string array";
  }
  if (theme !== "dark" && theme !== "light" && theme !== "system") {
    return "ui.theme is not dark, light or system";
  }
  if (singleKeys !== undefined && singleKeys !== false) return "ui.singleKeys is not false";
  if (debugModes !== undefined && !(Array.isArray(debugModes) && debugModes.every(isDebugMode))) {
    return "ui.debugModes is not an array of debug modes";
  }
  if (toolApprovals !== undefined && !isStringArray(toolApprovals)) {
    return "ui.toolApprovals is not a string array";
  }
  const validApprovals = toolApprovals
    ? once(toolApprovals).filter(isApprovalKey).sort()
    : undefined;
  if (panelVisible !== undefined && typeof panelVisible !== "boolean") {
    return "ui.panelVisible is not a boolean";
  }
  if (dockedCardId !== undefined && typeof dockedCardId !== "string") {
    return "ui.dockedCardId is not a string";
  }
  if (bottomDockedCardId !== undefined && typeof bottomDockedCardId !== "string") {
    return "ui.bottomDockedCardId is not a string";
  }
  if (dockWidth !== undefined && (typeof dockWidth !== "number" || !Number.isFinite(dockWidth))) {
    return "ui.dockWidth is not a number";
  }
  if (
    dockHeight !== undefined &&
    (typeof dockHeight !== "number" || !Number.isFinite(dockHeight))
  ) {
    return "ui.dockHeight is not a number";
  }
  if (
    panelWidth !== undefined &&
    (typeof panelWidth !== "number" || !Number.isFinite(panelWidth))
  ) {
    return "ui.panelWidth is not a number";
  }
  if (shellLayout !== undefined && shellLayout !== "cards" && shellLayout !== "classic") {
    return "ui.shellLayout is not cards or classic";
  }
  return {
    focusId,
    expandedRows: once(expandedRows),
    recent: once(recent).slice(0, MAX_RECENT),
    pinned: once(pinned),
    theme,
    ...(panelVisible === undefined ? {} : { panelVisible }),
    ...(shellLayout === undefined ? {} : { shellLayout }),
    ...(singleKeys === undefined ? {} : { singleKeys }),
    ...(debugModes === undefined || debugModes.length === 0
      ? {}
      : { debugModes: DEBUG_MODES.filter((m) => debugModes.includes(m)) }),
    ...(validApprovals === undefined || validApprovals.length === 0
      ? {}
      : { toolApprovals: validApprovals }),
    ...(dockedCardId === undefined ? {} : { dockedCardId }),
    ...(bottomDockedCardId === undefined || bottomDockedCardId === dockedCardId
      ? {}
      : { bottomDockedCardId }),
    ...(dockWidth === undefined ? {} : { dockWidth: clampDockWidth(dockWidth) }),
    ...(dockHeight === undefined ? {} : { dockHeight: clampDockHeight(dockHeight) }),
    ...(panelWidth === undefined ? {} : { panelWidth: clampPanelWidth(panelWidth) }),
    ...(dismissedActions === undefined ? {} : { dismissedActions: once(dismissedActions) }),
    ...(collapsedSections === undefined ? {} : { collapsedSections: once(collapsedSections) }),
  };
}
