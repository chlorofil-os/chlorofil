/** Building blocks shared by the shell tool modules (spec 07-commands §5). */
import { readOnlyRefusal, selectReadOnly } from "../access";
import type { ToolAnnotations, ToolEnv } from "../commandTypes";
import { ToolError } from "../toolResults";
import { capabilitiesOf, type CardId, type CardNode, type WorkspaceState } from "../model";
import { MAX_TITLE_LENGTH } from "../naming";
import { selectNode } from "../selectors";
import { invalidArguments, isRefusal, NOT_FOUND, type Refusal, refuse } from "../refusal";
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

/** The id a create may name for its card: a UUID, as the contract's `CardId`. */
export const NEW_CARD_ID = {
  type: "string",
  format: "uuid",
  description: "Id for the new card: a UUID no card of the workspace has.",
} as const;

export const INDEX = { type: "integer", minimum: 0, description: "Position, 0 = first." } as const;

export const NO_ARGS = { type: "object", properties: {}, additionalProperties: false } as const;

export function cardExists(state: WorkspaceState, id: CardId): true | Refusal {
  return selectNode(state.tree, id) ? true : NOT_FOUND;
}

export function cardOrReason(state: WorkspaceState, id: CardId): CardNode | Refusal {
  return selectNode(state.tree, id) ?? NOT_FOUND;
}

/** `canCall` of every rename path (rename itself, starting a rename). */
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
 * Counts code points once trimmed, worded as the schema check would; a blank title is the caller's
 * to handle.
 */
export function titleProblem(title: string | undefined): true | Refusal {
  if (title === undefined || Array.from(title.trim()).length <= MAX_TITLE_LENGTH) return true;
  const details = `/title must have at most ${MAX_TITLE_LENGTH} characters once trimmed`;
  return invalidArguments(details);
}

/** For handlers, after `canCall` passed on the same state. */
export function requireCard(state: WorkspaceState, id: CardId): CardNode {
  const node = selectNode(state.tree, id);
  if (!node) throw new ToolError(NOT_FOUND);
  return node;
}

/**
 * Dispatches a mutation that must change state: a rejected action (the reducer returned `before`)
 * is an execution error with `reason`. `before` defaults to the call's start state, right for a
 * handler's first dispatch.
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

/** Most ids an id-list tool takes. */
export const MAX_CARD_IDS = 500;

/** `cardIds` of an id-list tool or a batch action. */
export const CARD_IDS = {
  type: "array",
  items: CARD_ID,
  minItems: 1,
  maxItems: MAX_CARD_IDS,
  uniqueItems: true,
  description: "Card ids, 1–500, each once; the call applies to all of them or to none.",
} as const;

/**
 * The cards an id-list tool names: `cardIds`, else `[cardId]`; refused unless exactly one of the
 * two is given.
 */
export function idsOf(args: {
  readonly cardId?: CardId | undefined;
  readonly cardIds?: readonly CardId[] | undefined;
}): readonly CardId[] | Refusal {
  const { cardId, cardIds } = args;
  if ((cardId === undefined) === (cardIds === undefined)) {
    const details = "give exactly one of cardId and cardIds";
    return invalidArguments(details);
  }
  return cardIds ?? (cardId === undefined ? [] : [cardId]);
}

/**
 * Runs `steps` against `state` the way the handler will: each step is checked on the state the
 * steps before it left, and its refusal, naming its card, refuses the whole call. Returns the state
 * after all of them.
 */
export function planSteps<T>(
  state: WorkspaceState,
  steps: readonly T[],
  check: (step: T, state: WorkspaceState) => true | Refusal,
  actionOf: (step: T, state: WorkspaceState) => WorkspaceAction | undefined,
  idOf: (step: T) => CardId = String,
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

/** `refusal` naming card `id` in its params, unless it names one already. */
export function withCard(refusal: Refusal, id: CardId): Refusal {
  return refusal.params["cardId"] !== undefined
    ? refusal
    : { ...refusal, params: { ...refusal.params, cardId: id } };
}
