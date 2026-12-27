/**
 * Building blocks shared by the shell tool modules (spec 07-commands §5): annotation sets, schema
 * fragments and the dispatch-or-fail helper. Pure: tools only dispatch spec 01-model §3 actions.
 */
import { readOnlyRefusal, selectReadOnly } from "../access";
import type { ToolAnnotations, ToolEnv } from "../commandTypes";
import { ToolError } from "../toolResults";
import { capabilitiesOf, type CardId, type CardNode, type WorkspaceState } from "../model";
import { MAX_TITLE_LENGTH } from "../naming";
import { selectNode } from "../selectors";
import { isRefusal, NOT_FOUND, type Refusal, refuse } from "../refusal";
import { editProblem } from "../rules";
import { reducer, type WorkspaceAction } from "../workspace";

/** R / — / I / D of the spec 07-commands §5 table. */
export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: false,
};
export const MUTATING: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
};
export const IDEMPOTENT: ToolAnnotations = { ...MUTATING, idempotentHint: true };
export const DESTRUCTIVE: ToolAnnotations = { ...MUTATING, destructiveHint: true };

export const CARD_ID = {
  type: "string",
  minLength: 1,
  maxLength: 128,
  description: 'Card id: "root" or a UUID.',
} as const;

/** The id a create may name for its card (decision 283): a UUID, as the contract's `CardId`. */
export const NEW_CARD_ID = {
  type: "string",
  format: "uuid",
  description: "Id for the new card: a UUID no card of the workspace has.",
} as const;

export const INDEX = { type: "integer", minimum: 0, description: "Position, 0 = first." } as const;

export const NO_ARGS = { type: "object", properties: {}, additionalProperties: false } as const;

/** `canCall` building block: the card exists, or the refusal. */
export function cardExists(state: WorkspaceState, id: CardId): true | Refusal {
  return selectNode(state.tree, id) ? true : NOT_FOUND;
}

/** `canCall` building block: the card, or the refusal when it is missing. */
export function cardOrReason(state: WorkspaceState, id: CardId): CardNode | Refusal {
  return selectNode(state.tree, id) ?? NOT_FOUND;
}

/**
 * `canCall` of every rename path (rename itself, starting a rename); not a card in a bin or a
 * locked one (spec 01-model §4, §5), nor one the caller may only view (spec 06-persistence-sync
 * §9.3).
 */
export function renamable(state: WorkspaceState, id: CardId): true | Refusal {
  const node = cardOrReason(state, id);
  if (isRefusal(node)) return node;
  const editable = editProblem(state.tree, id);
  if (editable !== true) return editable;
  if (selectReadOnly(state, id)) return readOnlyRefusal(id);
  return capabilitiesOf(node).canRename
    ? true
    : refuse("notRenamable", "This card cannot be renamed");
}

/**
 * A title longer than `MAX_TITLE_LENGTH` characters (code points) once trimmed, as the schema
 * check would word it (`invalidArguments`); a blank one is the caller's to handle.
 */
export function titleProblem(title: string | undefined): true | Refusal {
  if (title === undefined || Array.from(title.trim()).length <= MAX_TITLE_LENGTH) return true;
  const details = `/title must have at most ${MAX_TITLE_LENGTH} characters once trimmed`;
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details });
}

/** The card, or a `ToolError` (for handlers, after `canCall` passed on the same state). */
export function requireCard(state: WorkspaceState, id: CardId): CardNode {
  const node = selectNode(state.tree, id);
  if (!node) throw new ToolError(NOT_FOUND);
  return node;
}

/**
 * Dispatches a mutation that must change state: a rejected action (the reducer returned `before`,
 * spec 01-model §3) is an execution error with `reason` (spec 07-commands §2; a string is code
 * `rejected`). `before` defaults to the call's start state, right for a handler's first dispatch.
 */
export function commit(
  env: ToolEnv,
  action: WorkspaceAction,
  reason: string | Refusal,
  before: WorkspaceState = env.state,
): WorkspaceState {
  const next = env.dispatch(action);
  if (next === before) {
    throw new ToolError(typeof reason === "string" ? refuse("rejected", reason) : reason);
  }
  return next;
}

/** Most ids an id-list tool takes (spec 07-commands §5.2). */
export const MAX_CARD_IDS = 500;

/**
 * `cardIds` of an id-list tool or a batch action (spec 07-commands §5.2): 1–500 card ids, each
 * once.
 */
export const CARD_IDS = {
  type: "array",
  items: CARD_ID,
  minItems: 1,
  maxItems: MAX_CARD_IDS,
  uniqueItems: true,
  description: "Card ids, 1–500, each once; the call applies to all of them or to none.",
} as const;

/**
 * The cards an id-list tool names (spec 07-commands §5.2): `cardIds`, else `[cardId]`; the
 * `invalidArguments` refusal unless exactly one of the two is given.
 */
export function idsOf(args: {
  readonly cardId?: CardId | undefined;
  readonly cardIds?: readonly CardId[] | undefined;
}): readonly CardId[] | Refusal {
  const { cardId, cardIds } = args;
  if ((cardId === undefined) === (cardIds === undefined)) {
    const details = "give exactly one of cardId and cardIds";
    return refuse("invalidArguments", `Invalid arguments: ${details}`, { details });
  }
  return cardIds ?? (cardId === undefined ? [] : [cardId]);
}

/**
 * Runs `steps` against `state` the way the handler will, one step per card in order: each step's
 * refusal (`check`, on the state the steps before it left) refuses the whole call, naming its
 * card (spec 07-commands §5.2: all-or-nothing, the first refusal with its `cardId`); a step whose
 * action the reducer rejects is refused `rejected`. Returns the state after all of them.
 */
export function planSteps<T>(
  state: WorkspaceState,
  steps: readonly T[],
  check: (step: T, state: WorkspaceState) => true | Refusal,
  actionOf: (step: T, state: WorkspaceState) => WorkspaceAction | undefined,
  idOf: (step: T) => CardId,
): WorkspaceState | Refusal {
  let current = state;
  for (const step of steps) {
    const allowed = check(step, current);
    if (allowed !== true) return withCard(allowed, idOf(step));
    const action = actionOf(step, current);
    if (!action) continue;
    const next = reducer(current, action);
    if (next === current) return withCard(refuse("rejected", "The change was refused"), idOf(step));
    current = next;
  }
  return current;
}

/** `refusal` naming card `id` in its params (`cardId`), unless it names one already. */
export function withCard(refusal: Refusal, id: CardId): Refusal {
  return refusal.params["cardId"] !== undefined
    ? refusal
    : { ...refusal, params: { ...refusal.params, cardId: id } };
}
