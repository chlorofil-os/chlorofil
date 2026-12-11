/**
 * The parts of a user message (spec 08-assistant §1.1, decision 286): the checks an assistant
 * card's data passes, what a message pins and attaches, and its text form for a provider that
 * reads only text (spec 08-assistant §5). Pure.
 */
import { type BlobInfo, isBlobInfo } from "../blobs";
import type { CardId } from "../model";
import { MAX_CARD_PARTS, MAX_FILE_PARTS } from "./limits";
import type { UserContent, UserPart } from "./provider";

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether `value` is one part: text, a card by id, or a file as its blob and name. */
export function isUserPart(value: unknown): value is UserPart {
  if (!isObject(value)) return false;
  switch (value["type"]) {
    case "text":
      return typeof value["text"] === "string";
    case "card":
      return typeof value["cardId"] === "string" && value["cardId"] !== "";
    case "file":
      return isBlobInfo(value["blob"]) && typeof value["name"] === "string";
    default:
      return false;
  }
}

/**
 * Whether `value` is a user message's content: a string, or parts with at most `MAX_CARD_PARTS`
 * card parts and `MAX_FILE_PARTS` file parts.
 */
export function isUserContent(value: unknown): value is UserContent {
  if (typeof value === "string") return true;
  if (!Array.isArray(value) || !value.every(isUserPart)) return false;
  const count = (type: UserPart["type"]) => value.filter((part) => part.type === type).length;
  return count("card") <= MAX_CARD_PARTS && count("file") <= MAX_FILE_PARTS;
}

/** The cards `content` pins, each once, in order. */
export function cardParts(content: UserContent): readonly CardId[] {
  if (typeof content === "string") return [];
  const ids = content.flatMap((part) => (part.type === "card" ? [part.cardId] : []));
  return [...new Set(ids)];
}

/** A file part: the blob and the name it was attached under. */
export interface FilePart {
  readonly blob: BlobInfo;
  readonly name: string;
}

/** The files `content` attaches, in order. */
export function fileParts(content: UserContent): readonly FilePart[] {
  if (typeof content === "string") return [];
  return content.flatMap((part) =>
    part.type === "file" ? [{ blob: part.blob, name: part.name }] : [],
  );
}

/** The typed text of `content`: its text parts, one per line. */
export function typedText(content: UserContent): string {
  if (typeof content === "string") return content;
  return content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");
}

/** A link label without the brackets that would end it. */
const label = (title: string) => title.replace(/[[\]]/g, "");

/**
 * `content` as text: the typed text, then each pinned card as a Markdown card link (`#/c/<id>`,
 * spec 05-shell §2.5; labelled by `titleOf`, "card" without a title) and each file by name, one
 * per line.
 */
export function userText(
  content: UserContent,
  titleOf: (id: CardId) => string | undefined = () => undefined,
): string {
  if (typeof content === "string") return content;
  const cards = cardParts(content).map(
    (id) => `[${label(titleOf(id) ?? "") || "card"}](#/c/${id})`,
  );
  const files = fileParts(content).map(({ name }) => name);
  return [typedText(content), ...cards, ...files].filter((line) => line !== "").join("\n");
}

/**
 * The content a message keeps for `text` and the parts beside it: the trimmed text alone when
 * nothing is pinned or attached, else a text part (when there is text) followed by the cards,
 * each once, and the files.
 */
export function userContent(text: string, parts: readonly UserPart[] = []): UserContent {
  const typed = text.trim();
  const cards = cardParts(parts).map((cardId): UserPart => ({ type: "card", cardId }));
  const files = fileParts(parts).map(({ blob, name }): UserPart => ({ type: "file", blob, name }));
  if (cards.length === 0 && files.length === 0) return typed;
  return [...(typed ? [{ type: "text" as const, text: typed }] : []), ...cards, ...files];
}

/** What `conversationBlobs` reads of a conversation: its messages and its user rows' parts. */
interface PartHolders {
  readonly messages: readonly { readonly role: string; readonly content: unknown }[];
  readonly transcript: readonly { readonly kind: string; readonly parts?: readonly UserPart[] }[];
}

/**
 * The blobs a conversation holds (spec 08-assistant §1.1, decision 288), each once: the files of
 * its user messages and of its user rows (a turn refused as busy is a row only).
 */
export function conversationBlobs({ messages, transcript }: PartHolders): readonly BlobInfo[] {
  const held = [
    ...messages.flatMap((m) =>
      m.role === "user" && isUserContent(m.content) ? fileParts(m.content) : [],
    ),
    ...transcript.flatMap((item) => (item.kind === "user" ? fileParts(item.parts ?? []) : [])),
  ];
  const byId = new Map(held.map(({ blob }) => [blob.id, blob]));
  return [...byId.values()];
}
