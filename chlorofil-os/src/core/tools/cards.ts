/**
 * Card-type tools `card.<type>.<name>` (spec 07-commands §5, spec 07-commands §6): one per action
 * of every registered card type, with `cardId` added to the action's input schema (`cardIds` for a
 * batch action, §6.2, decision 157). The handler runs the type's pure action on the call's state to
 * read its `result` and the cards it creates (the registry's side channel), then dispatches
 * `runCardAction`, whose reducer case applies the same pure run's data, and one `addChild` per new
 * card: one call, one audit entry, one undo step. No view runs. An action with `load` (decision
 * 304) is async: its handler awaits the load, then does the same on the state of that moment.
 */
import type { CommandRegistry, ToolEnv } from "../commandTypes";
import { htmlAppProblem } from "../flags";
import { ToolError } from "../toolResults";
import {
  isJsonValue,
  isPlainObject,
  type JsonObject,
  type JsonSchema,
  type JsonValue,
  type ObjectSchema,
  stringProp,
} from "../jsonSchema";
import type { WorkspaceState } from "../model";
import {
  actionToolName,
  type AnyCardAction,
  type CardActionDef,
  type CardTypeDef,
  dataValid,
  isBatchAction,
  listCardTypes,
  onCardTypesChanged,
} from "../registry";
import { selectNode } from "../selectors";
import { isRefusal, messageOf, outsideScope, type Refusal, refuse } from "../refusal";
import { addChildProblem, editProblem, linkDataProblem, runCardAction } from "../rules";
import { reducer, type WorkspaceAction } from "../workspace";
import { CARD_ID, CARD_IDS, cardOrReason, commit, titleProblem, withCard } from "./common";

/** The action's schema with the required `cardId` the registry adds (spec 07-commands §3). */
export function withCardId(schema: JsonSchema): ObjectSchema {
  if (schema.properties && Object.hasOwn(schema.properties, "cardId")) {
    throw new Error("an action's inputSchema must not declare cardId");
  }
  return {
    ...schema,
    type: "object",
    properties: { cardId: CARD_ID, ...schema.properties },
    required: ["cardId", ...(schema.required ?? [])],
  };
}

/**
 * A batch action's schema with the required `cardIds` the registry adds (spec 07-commands §6.2).
 */
export function withCardIds(schema: JsonSchema): ObjectSchema {
  if (schema.properties && Object.hasOwn(schema.properties, "cardIds")) {
    throw new Error("a batch action's inputSchema must not declare cardIds");
  }
  return {
    ...schema,
    type: "object",
    properties: { cardIds: CARD_IDS, ...schema.properties },
    required: ["cardIds", ...(schema.required ?? [])],
  };
}

/** An action's tool input schema: with `cardIds` for a batch action, else `cardId`. */
export function actionInputSchema(action: AnyCardAction<unknown>): ObjectSchema {
  return isBatchAction(action) ? withCardIds(action.inputSchema) : withCardId(action.inputSchema);
}

/** The cards an action call names: `cardIds` of a batch action, else `[cardId]`. */
function idsOfArgs(args: unknown): readonly string[] {
  if (isPlainObject(args) && Array.isArray(args["cardIds"])) {
    return args["cardIds"].filter((id): id is string => typeof id === "string");
  }
  const id = stringProp(args, "cardId");
  return id === undefined ? [] : [id];
}

/** The arguments the action's `run` gets: the call's without `cardId` / `cardIds`. */
function runArgs(args: Readonly<Record<string, unknown>>): JsonObject {
  return Object.fromEntries(
    Object.entries(args).filter(
      (entry): entry is [string, JsonValue] =>
        entry[0] !== "cardId" && entry[0] !== "cardIds" && isJsonValue(entry[1]),
    ),
  );
}

/**
 * Why card `id` does not take `def`'s action now (its own checks, before the run): missing, of
 * another type, in a bin, locked (unless the action runs `whileLocked`, spec 01-model §5), or with
 * data its type does not accept.
 */
function cardProblem(
  state: WorkspaceState,
  def: CardTypeDef,
  id: string,
  whileLocked: boolean,
): true | Refusal {
  const node = cardOrReason(state, id);
  if (isRefusal(node)) return node;
  if (node.type !== def.type) {
    const reason = `This card is not a ${def.label} card (${node.type})`;
    return refuse("wrongType", reason, { expected: def.label, type: node.type });
  }
  const editable = editProblem(state.tree, node.id, whileLocked);
  if (editable !== true) return editable;
  return dataValid(def, node.data)
    ? true
    : refuse("storedDataInvalid", "The card's data is invalid for its type", { type: def.label });
}

/**
 * The actions of one call (spec 07-commands §6, decision 157): `runCardAction` on the named cards
 * when the run changed any, then for a batch action each card it creates (`addChild`, with a
 * `rename` for a given title), new ids from the call; or the run's refusal.
 */
function callActions(
  env: ToolEnv,
  state: WorkspaceState,
  name: string,
  ids: readonly string[],
  args: JsonObject,
  loaded?: JsonValue,
): { readonly actions: WorkspaceAction[]; readonly result: JsonValue } | Refusal {
  const outcome = runCardAction(
    ids.map((id) => selectNode(state.tree, id)),
    name,
    args,
    loaded,
  );
  if (!outcome.ok) return outcome.refusal;
  for (const [id, data] of outcome.data) {
    const link = linkDataProblem(state.tree, id, data);
    if (link !== true) return link;
  }
  const stamp = env.stamp();
  const run: WorkspaceAction = {
    type: "runCardAction",
    ids: [...ids],
    name,
    args,
    ...(loaded === undefined ? {} : { loaded }),
    stamp,
  };
  const actions: WorkspaceAction[] = outcome.data.size > 0 ? [run] : [];
  for (const card of outcome.create) {
    const id = env.newId();
    actions.push({
      type: "addChild",
      id,
      parentId: card.parentId,
      cardType: card.type,
      ...(card.title?.trim() ? { title: card.title } : {}),
      ...(card.data === undefined ? {} : { data: card.data }),
      stamp,
    });
  }
  return { actions, result: outcome.result };
}

/**
 * Whether `actions` apply to `state` one after the other (all or nothing, spec 07-commands §6.2):
 * each created card passes `workspace.card.create`'s checks in the caller's scope; the first
 * refusal.
 */
function applies(
  env: ToolEnv,
  state: WorkspaceState,
  actions: readonly WorkspaceAction[],
): true | Refusal {
  let current = state;
  for (const action of actions) {
    if (action.type === "addChild") {
      if (!env.inScope(action.parentId)) return outsideScope(action.parentId);
      const long = titleProblem(action.title);
      if (long !== true) return long;
      const problem = addChildProblem(current.tree, action.parentId, action.cardType, action.data);
      if (problem !== true) return problem;
    }
    const next = reducer(current, action);
    if (next === current && action.type !== "rename") {
      return refuse("rejected", "The action's changes were refused");
    }
    current = next;
  }
  return true;
}

/** An aborted async action (spec 07-commands §6.1, decision 304), as the registry words it. */
const CANCELLED = refuse("declined", "cancelled by the caller");

/**
 * An async action's `load` (decision 304): its JSON result, or the refusal of an abort
 * (`declined`), a throw or a non-JSON value (`actionFailed`).
 */
async function loadFor(
  env: ToolEnv,
  action: CardActionDef<unknown>,
  name: string,
  cardId: string,
  args: JsonObject,
): Promise<JsonValue | Refusal> {
  const node = selectNode(env.state.tree, cardId);
  const failed = (message: string) => refuse("actionFailed", message, { name, message });
  try {
    const loaded = await action.load?.(node?.data, args, {
      cardId,
      ...(env.signal ? { signal: env.signal } : {}),
    });
    if (env.signal?.aborted) return CANCELLED;
    return isJsonValue(loaded) ? loaded : failed(`${name} loaded a value that is not JSON`);
  } catch (error) {
    return env.signal?.aborted ? CANCELLED : failed(messageOf(error));
  }
}

/**
 * The handler of an async action (spec 07-commands §6.1, decision 304): awaits `load`, checks the
 * card again on the state then (`env.current()`), and runs the pure action on it with `loaded`.
 */
async function runLoaded(
  env: ToolEnv,
  def: CardTypeDef,
  name: string,
  action: CardActionDef<unknown>,
  args: Readonly<Record<string, unknown>>,
): Promise<JsonValue> {
  const [cardId = ""] = idsOfArgs(args);
  const loaded = await loadFor(env, action, name, cardId, runArgs(args));
  if (isRefusal(loaded)) throw new ToolError(loaded);
  const state = env.current();
  const problem = cardProblem(state, def, cardId, action.whileLocked === true);
  if (problem !== true) throw new ToolError(problem);
  const planned = callActions(env, state, name, [cardId], runArgs(args), loaded);
  if (isRefusal(planned)) throw new ToolError(planned);
  for (const next of planned.actions) commit(env, next, `${name} did not apply`, env.current());
  return planned.result;
}

function registerAction(
  registry: CommandRegistry,
  def: CardTypeDef,
  name: string,
  action: AnyCardAction<unknown>,
): () => void {
  const batch = isBatchAction(action);
  const loads = !batch && action.load !== undefined;
  return registry.register({
    name: actionToolName(def.type, name),
    title: action.title,
    description: action.description,
    inputSchema: actionInputSchema(action),
    ...(action.outputSchema ? { outputSchema: action.outputSchema } : {}),
    annotations: action.annotations,
    exposedTo:
      action.exposedTo ??
      (def.iframe ? ["ui", "assistant", "iframe", "external"] : ["ui", "assistant", "external"]),
    ...(loads ? {} : { sync: true as const }),
    canCall: (args, env) => {
      const { state } = env;
      const html = htmlAppProblem(env, actionToolName(def.type, name), {
        type: def.type,
        data: args,
      });
      if (html !== true) return html;
      const ids = idsOfArgs(args);
      for (const id of ids) {
        const problem = cardProblem(state, def, id, action.whileLocked === true);
        if (problem !== true) return batch ? withCard(problem, id) : problem;
      }
      if (!batch) return true;
      const planned = callActions(env, state, name, ids, runArgs(args));
      if (isRefusal(planned)) return planned;
      return applies(env, state, planned.actions);
    },
    /** A refusal names its reason; an action that changed nothing is a success. */
    handler: (args, env) => {
      if (loads && !isBatchAction(action)) return runLoaded(env, def, name, action, args);
      const ids = idsOfArgs(args);
      const planned = callActions(env, env.state, name, ids, runArgs(args));
      if (isRefusal(planned)) throw new ToolError(planned);
      let state = env.state;
      for (const next of planned.actions) {
        if (next.type === "rename") state = env.dispatch(next);
        else state = commit(env, next, `${name} did not apply`, state);
      }
      return planned.result;
    },
    _meta: {
      "chlorofil/action": "runCardAction",
      "chlorofil/clientOnly": true,
      ...(action.audited === false ? { "chlorofil/unaudited": true } : {}),
    },
  });
}

/** Registers every action of `def`; all or none (a schema error unregisters the ones before). */
function registerType(registry: CommandRegistry, def: CardTypeDef): () => void {
  const offs: (() => void)[] = [];
  const off = () => {
    for (const unregister of offs) unregister();
  };
  try {
    for (const [name, action] of Object.entries(def.actions ?? {})) {
      offs.push(registerAction(registry, def, name, action));
    }
  } catch (error) {
    off();
    throw error;
  }
  return off;
}

/**
 * Registers the actions of every card type now registered, and of every type registered later
 * (spec 02-card-types §2.1: registering a type registers its actions; a schema outside the spec
 * 07-commands §10 subset fails the type's registration, `registerCardType` rethrows). A removed
 * type takes its tools with it. Returns one function that unregisters them all.
 */
export function registerCardTypeTools(registry: CommandRegistry): () => void {
  const byType = new Map<CardTypeDef, () => void>();
  const sync = () => {
    const current = new Set(listCardTypes());
    for (const [def, off] of byType) {
      if (current.has(def)) continue;
      off();
      byType.delete(def);
    }
    for (const def of current) {
      if (!byType.has(def)) byType.set(def, registerType(registry, def));
    }
  };
  sync();
  const stop = onCardTypesChanged(sync);
  return () => {
    stop();
    for (const off of byType.values()) off();
    byType.clear();
  };
}
