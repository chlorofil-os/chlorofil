/**
 * The assistant's per-turn context (spec 08-assistant §3), built from selectors only: the scope
 * root's (the assistant card's parent) meta, summary, rolled-up `facts` and `describe()`, its path,
 * its children (≤ 50, then a count; the assistant card left out) with their summaries and `facts`
 * (spec 04-facts-query §1.2), the stage's card when it lies in the scope, and the registered card
 * types, and what app cards forwarded to the card (`apps`, appInbox.ts). Everything a card's owner
 * or an app wrote (titles, summaries, `describe()`, path context, forwarded content) sits inside an
 * untrusted data block (spec 08-assistant §6). The 16KB budget drops apps, extra children and then pins first.
 */
import type { JsonObject, JsonValue } from "../jsonSchema";
import type { AppInput } from "./appInbox";
import { type CardId, type CardNode, liveChildren, type WorkspaceState } from "../model";
import { selectPathEntries } from "../pathContext";
import { describeCard, listCardTypes, type Summary } from "../registry";
import {
  selectCardMeta,
  selectChildSummaries,
  selectNode,
  selectInBin,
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
  readonly pinned?: readonly CardId[];
  /** App content forwarded to the card (spec 02-card-types §5.2), each already cut to size. */
  readonly apps?: readonly AppInput[];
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

/** Shared boundary for the picker and the provider. */
export function scopedCard(
  state: WorkspaceState,
  input: ContextInput,
  id: CardId,
): CardNode | undefined {
  if (id === input.self || selectInBin(state.tree, id)) return undefined;
  const path = selectPath(state.tree, id);
  return path.some((n) => n.id === input.scope) ? selectNode(state.tree, id) : undefined;
}

/**
 * The context for the next model turn of the assistant card `self`, at most `MAX_CONTEXT_BYTES`
 * serialised: `card` is the scope root (the assistant card's parent), `stage` the card on the
 * stage when it lies inside the scope (the docked case, spec 08-assistant §1), `apps` the content
 * app cards forwarded (`{ id, method, app }`, the content in an untrusted block).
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

  const pins = [...new Set(input.pinned)].flatMap((id) => {
    const node = scopedCard(state, input, id);
    return node ? [cardEntry(state, node, true)] : [];
  });
  let pinCount = pins.length;
  let forwarded = apps.length > 0;
  const build = (kept: number, describe: boolean, extras: boolean): JsonObject => ({
    assistant: { id: input.self },
    ...(pinCount ? { pinned: pins.slice(0, pinCount) } : {}),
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
  });

  let kept = Math.min(children.length, MAX_CONTEXT_CHILDREN);
  let context = build(kept, true, true);
  if (forwarded && byteLength(context) > MAX_CONTEXT_BYTES) {
    forwarded = false;
    context = build(kept, true, true);
  }
  while (kept > 10 && byteLength(context) > MAX_CONTEXT_BYTES) {
    kept = Math.max(10, kept - 10);
    context = build(kept, true, true);
  }
  while (pinCount > 0 && byteLength(context) > MAX_CONTEXT_BYTES) {
    pinCount -= 1;
    context = build(kept, true, true);
  }
  while (kept > 0 && byteLength(context) > MAX_CONTEXT_BYTES) {
    kept -= 1;
    context = build(kept, true, true);
  }
  if (byteLength(context) > MAX_CONTEXT_BYTES) context = build(0, false, true);
  if (byteLength(context) > MAX_CONTEXT_BYTES) context = build(0, false, false);
  if (byteLength(context) > MAX_CONTEXT_BYTES)
    return { assistant: { id: input.self }, card: { id: root.id } };
  return context;
}
