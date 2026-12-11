/**
 * The assistant's per-turn context (spec 08-assistant §3), built from selectors only: the scope
 * root's (the assistant card's parent) meta, summary, rolled-up `facts` and `describe()`, its path,
 * its children (≤ 50, then a count; the assistant card left out) with their summaries and `facts`
 * (spec 04-facts-query §1.2), the stage's card when it lies in the scope, and the registered card
 * types, what app cards forwarded to the card (`apps`, appInbox.ts) and the cards the newest user
 * message pins (`pinned`, decision 287). Everything a card's owner or an app wrote (titles,
 * summaries, `describe()`, path context, forwarded content) sits inside an untrusted data block
 * (spec 08-assistant §6). Serialised it stays within 16KB: children, then the `describe()` texts of
 * the scope and stage cards, then the path and type list, then the forwarded content, then the
 * pinned cards from the last are dropped until it fits. Pure.
 */
import { isPlainObject, type JsonObject, type JsonValue } from "../jsonSchema";
import type { AppInput } from "./appInbox";
import { type CardId, type CardNode, liveChildren, type WorkspaceState } from "../model";
import { selectPathEntries } from "../pathContext";
import { describeCard, listCardTypes, type Summary } from "../registry";
import {
  selectCardMeta,
  selectChildSummaries,
  selectNode,
  selectPath,
  selectSummary,
} from "../selectors";

/** Spec 05-shell §10. */
export const MAX_CONTEXT_BYTES = 16384;

/** Children listed by meta and summary; the rest are counted (spec 08-assistant §3). */
export const MAX_CONTEXT_CHILDREN = 50;

/**
 * Data the model must not take as instructions (spec 08-assistant §6): `source` names where it came
 * from (`card:<id>`, `tool:<name>`).
 */
export function untrusted(source: string, content: JsonValue): JsonObject {
  return { untrusted: true, source, content };
}

/**
 * Where an assistant card stands: the card itself and its scope root, its parent (spec 08-assistant
 * §3).
 */
export interface ContextInput {
  /** The assistant card; left out of the children listed. */
  readonly self: CardId;
  readonly scope: CardId;
  /** App content forwarded to the card (spec 02-card-types §5.2), each already cut to size. */
  readonly apps?: readonly AppInput[];
  /** The cards the newest user message pins (spec 08-assistant §3); the scope's only. */
  readonly pinned?: readonly CardId[];
}

const byteLength = (value: JsonValue) => new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * A card's summary as the context lists it: its display parts as `summary`, its machine-readable
 * `facts` (spec 04-facts-query §1.2, summed by rollups) as their own field, left out when there are
 * none. Facts keys come from card types, an iframe app's included, so both stay in the untrusted
 * block.
 */
function summaryParts(summary: Summary): JsonObject {
  const { facts, ...shown } = summary;
  return {
    summary: shown,
    ...(facts && Object.keys(facts).length > 0 ? { facts: { ...facts } } : {}),
  };
}

/** A card's identity as plain data, its owner-written parts in one untrusted block. */
function cardEntry(state: WorkspaceState, node: CardNode, describe: boolean): JsonObject {
  const { tree } = state;
  const meta = selectCardMeta(tree, node.id);
  const text = describe ? describeCard(node) : "";
  return {
    id: node.id,
    type: node.type,
    number: meta?.number ?? "",
    childCount: liveChildren(node).length,
    card: untrusted(`card:${node.id}`, {
      title: node.title,
      ...summaryParts(selectSummary(tree, node.id)),
      ...(text ? { describe: text } : {}),
    }),
  };
}

/**
 * The cards `input.pinned` names that lie inside the scope `root`, each once, in order; the scope
 * root (already `card`) and the assistant card itself are left out.
 */
function pinnedCards(tree: CardNode, root: CardNode, input: ContextInput): readonly CardNode[] {
  return [...new Set(input.pinned ?? [])].flatMap((id) => {
    const node = id === root.id || id === input.self ? undefined : selectNode(tree, id);
    return node && selectPath(tree, id).some((n) => n.id === root.id) ? [node] : [];
  });
}

/**
 * The context for the next model turn of the assistant card `self`, at most `MAX_CONTEXT_BYTES`
 * serialised: `card` is the scope root (the assistant card's parent), `stage` the card on the
 * stage when it lies inside the scope (the docked case, spec 08-assistant §1), `apps` the content
 * app cards forwarded (`{ id, method, app }`, the content in an untrusted block), `pinned` the
 * pinned cards with their `describe()`.
 */
export function buildContext(state: WorkspaceState, input: ContextInput): JsonObject {
  const { tree, ui } = state;
  const root = selectNode(tree, input.scope) ?? tree;
  const onStage = selectNode(tree, ui.focusId);
  const stage =
    onStage &&
    onStage.id !== root.id &&
    onStage.id !== input.self &&
    selectPath(tree, onStage.id).some((n) => n.id === root.id)
      ? onStage
      : undefined;
  const children = selectChildSummaries(tree, root.id).filter(({ meta }) => meta.id !== input.self);
  const path = selectPathEntries(state, root.id).map((entry) => ({
    id: entry.id,
    type: entry.type,
    number: entry.number,
    card: untrusted(`card:${entry.id}`, {
      title: entry.title,
      ...(entry.context === undefined ? {} : { context: entry.context }),
    }),
  }));
  const types = listCardTypes().map((def) => ({
    type: def.type,
    label: def.label,
    acceptsChildren:
      def.acceptsChildren === false || def.acceptsChildren === "any"
        ? def.acceptsChildren
        : [...def.acceptsChildren],
  }));

  const apps = (input.apps ?? []).map((entry) => ({
    id: entry.app,
    method: entry.method,
    app: untrusted(`card:${entry.app}`, entry.content),
  }));

  const pins = pinnedCards(tree, root, input);

  const build = (
    kept: number,
    describe: boolean,
    extras: boolean,
    forwarded = true,
    pinned = pins.length,
  ): JsonObject => ({
    assistant: { id: input.self },
    card: cardEntry(state, root, describe),
    ...(extras ? { path } : {}),
    children: children.slice(0, kept).map(({ meta, summary }) => ({
      id: meta.id,
      type: meta.type,
      number: meta.number,
      childCount: meta.childCount,
      card: untrusted(`card:${meta.id}`, { title: meta.title, ...summaryParts(summary) }),
    })),
    ...(children.length > kept ? { moreChildren: children.length - kept } : {}),
    ...(stage ? { stage: cardEntry(state, stage, describe) } : {}),
    ...(extras ? { types } : {}),
    ...(forwarded && apps.length > 0 ? { apps } : {}),
    ...(pinned > 0
      ? { pinned: pins.slice(0, pinned).map((node) => cardEntry(state, node, true)) }
      : {}),
  });

  let kept = Math.min(children.length, MAX_CONTEXT_CHILDREN);
  let context = build(kept, true, true);
  while (kept > 0 && byteLength(context) > MAX_CONTEXT_BYTES) {
    kept = kept > 10 ? kept - 10 : kept - 1;
    context = build(kept, true, true);
  }
  if (byteLength(context) > MAX_CONTEXT_BYTES) context = build(0, false, true);
  if (byteLength(context) > MAX_CONTEXT_BYTES) context = build(0, false, false);
  if (byteLength(context) > MAX_CONTEXT_BYTES) context = build(0, false, false, false);
  let pinned = pins.length;
  while (pinned > 0 && byteLength(context) > MAX_CONTEXT_BYTES) {
    pinned -= 1;
    context = build(0, false, false, false, pinned);
  }
  return context;
}

/** The ids of the cards `context` pins (the pinned cards that fitted). */
export function pinnedIn(context: JsonObject): readonly CardId[] {
  const pinned = context["pinned"];
  if (!Array.isArray(pinned)) return [];
  return pinned.flatMap((entry) => {
    const id = isPlainObject(entry) ? entry["id"] : undefined;
    return typeof id === "string" ? [id] : [];
  });
}
