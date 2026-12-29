/** User content in stored conversations and provider requests (spec 08-assistant §1.1). */
import { isBlobInfo, type BlobInfo } from "../blobs";
import { isPlainObject } from "../jsonSchema";
import type { CardId } from "../model";
import { MAX_CARD_PARTS, MAX_FILE_PARTS } from "./limits";
import type { AssistantLimits, AssistantMessage } from "./provider";

export type UserPart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "card"; readonly cardId: CardId }
  | { readonly type: "file"; readonly blob: BlobInfo; readonly name: string };

export type UserContent = string | readonly UserPart[];

function isPart(value: unknown): value is UserPart {
  if (!isPlainObject(value)) return false;
  switch (value["type"]) {
    case "text":
      return typeof value["text"] === "string";
    case "card":
      return typeof value["cardId"] === "string" && value["cardId"].length > 0;
    case "file":
      return typeof value["name"] === "string" && isBlobInfo(value["blob"]);
    default:
      return false;
  }
}

export function isUserContent(value: unknown): value is UserContent {
  return (
    typeof value === "string" || (Array.isArray(value) && value.length > 0 && value.every(isPart))
  );
}

export function withinPartLimits(
  parts: readonly UserPart[],
  limits: AssistantLimits = {},
): boolean {
  return (
    parts.filter((p) => p.type === "card").length <= (limits.maxCardParts ?? MAX_CARD_PARTS) &&
    parts.filter((p) => p.type === "file").length <= (limits.maxFileParts ?? MAX_FILE_PARTS)
  );
}

export function cardIds(content: UserContent): CardId[] {
  return typeof content === "string"
    ? []
    : content.flatMap((p) => (p.type === "card" ? [p.cardId] : []));
}

export function messageBlobs(messages: readonly AssistantMessage[]): BlobInfo[] {
  return messages.flatMap((m) =>
    m.role === "user" && typeof m.content !== "string"
      ? m.content.flatMap((p) => (p.type === "file" ? [p.blob] : []))
      : [],
  );
}

export function userText(content: UserContent): string {
  if (typeof content === "string") return content;
  return content
    .map((p) => {
      if (p.type === "text") return p.text;
      if (p.type === "file") return p.name;
      const id = encodeURIComponent(p.cardId);
      return "[" + id + "](#/c/" + id + ")";
    })
    .join(" ");
}

/**
 * Card parts of earlier messages become text links, so they never trigger another lookup, even
 * after a scope change.
 */
export function providerHistory(messages: readonly AssistantMessage[]): AssistantMessage[] {
  const latest = messages.map((m) => m.role).lastIndexOf("user");
  return messages.map((m, i) =>
    i >= latest || m.role !== "user" || typeof m.content === "string"
      ? m
      : {
          ...m,
          content: m.content.map((p) =>
            p.type === "card" ? { type: "text" as const, text: userText([p]) } : p,
          ),
        },
  );
}
