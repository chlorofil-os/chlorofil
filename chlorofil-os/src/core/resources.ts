/**
 * Registry resources (spec 07-commands §8): read-only JSON views of the focus and of one card,
 * addressed by `chlorofil://` URIs. The command registry lists and reads them for its callers; the
 * scope check comes from it. Pure, no framework.
 */
import { cardMeta, dataAsJson } from "./cardInfo";
import type { Caller } from "./commandTypes";
import type { JsonValue } from "./jsonSchema";
import type { CardId, WorkspaceState } from "./model";
import { selectPathEntries } from "./pathContext";
import { describeCard } from "./registry";
import { selectNode, selectSummary } from "./selectors";

export type ResourceDescriptor = {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly mimeType: "application/json";
} & ({ readonly uri: string } | { readonly uriTemplate: string });

export interface ResourceContents {
  readonly contents: readonly {
    readonly uri: string;
    readonly mimeType: "application/json";
    readonly text: string;
  }[];
}

export class ResourceNotFoundError extends Error {
  override readonly name = "ResourceNotFound";
  constructor(uri: string) {
    super(`Unknown resource ${uri}`);
  }
}

export class ResourceAccessError extends Error {
  override readonly name = "ResourceNotAllowed";
}

/** Who reads: an app frame (no focus resource), and the cards its scope covers (none = all). */
export interface ResourceReader {
  readonly caller: Caller;
  readonly iframe: boolean;
  readonly covers?: (id: CardId) => boolean;
}

const FOCUS_URI = "chlorofil://focus";
const MAX_RESOURCE_DATA = 16 * 1024;
const CARD_URI = /^chlorofil:\/\/card\/([^/]+)(\/summary|\/path)?$/;
const MIME = "application/json";

const FOCUS_RESOURCE: ResourceDescriptor = {
  uri: FOCUS_URI,
  name: "focus",
  title: "Focused card",
  description: "The card on the stage: { id, path }, path = root..parent.",
  mimeType: MIME,
};

const CARD_RESOURCES: readonly ResourceDescriptor[] = [
  {
    uriTemplate: "chlorofil://card/{id}",
    name: "card",
    title: "Card",
    description: "A card's meta, summary, describe() text and data (≤ 16KB, else flagged).",
    mimeType: MIME,
  },
  {
    uriTemplate: "chlorofil://card/{id}/summary",
    name: "card-summary",
    title: "Card summary",
    description: "A card's summary: text, status, metrics, progress, facts.",
    mimeType: MIME,
  },
  {
    uriTemplate: "chlorofil://card/{id}/path",
    name: "card-path",
    title: "Card path",
    description: "Root..parent of a card: { id, title, type, number }[].",
    mimeType: MIME,
  },
];

/** The resources a reader sees: an app frame has no focus resource. */
export function listResources(iframe: boolean): readonly ResourceDescriptor[] {
  return iframe ? CARD_RESOURCES : [FOCUS_RESOURCE, ...CARD_RESOURCES];
}

/**
 * Reads `uri` in `state`; throws `ResourceNotFoundError` or `ResourceAccessError`. `data` over
 * 16KB serialised is left out and flagged `dataTruncated` (spec 07-commands §8).
 */
export function readResource(
  state: WorkspaceState,
  uri: string,
  reader: ResourceReader,
): ResourceContents {
  const json = (value: JsonValue): ResourceContents => ({
    contents: [{ uri, mimeType: MIME, text: JSON.stringify(value) }],
  });
  if (uri === FOCUS_URI) {
    if (reader.iframe) throw new ResourceAccessError(`${uri}: not for ${reader.caller}`);
    const id = state.ui.focusId;
    return json({ id, path: selectPathEntries(state, id) });
  }
  const match = CARD_URI.exec(uri);
  const encoded = match?.[1];
  if (encoded === undefined) throw new ResourceNotFoundError(uri);
  const id = decodeURIComponent(encoded);
  const node = selectNode(state.tree, id);
  if (!node) throw new ResourceNotFoundError(uri);
  if (reader.covers && !reader.covers(id)) {
    throw new ResourceAccessError(`${uri} is outside scope`);
  }
  const summary = selectSummary(state.tree, id);
  switch (match?.[2]) {
    case "/summary":
      return json(summary);
    case "/path":
      return json(selectPathEntries(state, id));
    default: {
      const data = dataAsJson(node);
      const small = JSON.stringify(data).length <= MAX_RESOURCE_DATA;
      return json({
        meta: cardMeta(state.tree, node),
        summary,
        describe: describeCard(node),
        ...(small ? { data } : { data: null, dataTruncated: true }),
      });
    }
  }
}
