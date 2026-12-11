/**
 * The assistant card's data (spec 08-assistant §1): the conversation, as `core/assistant/loop.ts`
 * keeps it. Pure checks only, so the type's registration loads none of the loop.
 */
import type { Conversation } from "@/core/assistant/loop";
import { MAX_CONVERSATION_BYTES } from "@/core/assistant/limits";
import { isUserContent, isUserPart } from "@/core/assistant/parts";

export type { Conversation } from "@/core/assistant/loop";

const STATUSES = new Set(["running", "done", "failed", "declined", "outsideScope"]);
const NOTICES = new Set([
  "unavailable",
  "busy",
  "budget",
  "length",
  "error",
  "stopped",
  "declined",
]);

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === "string";

/** `value` is absent, or passes `check`. */
const optional = (value: unknown, check: (v: unknown) => boolean) =>
  value === undefined || check(value);

/** A proposed call kept in the history: string id and name, any arguments. */
const isCall = (c: unknown) => isObject(c) && isString(c["id"]) && isString(c["name"]);

/**
 * One provider message (spec 08-assistant §5 `AssistantMessage`), with the fields of its role: a
 * user message's content is text or parts (spec 08-assistant §1.1), any other's text.
 */
function isMessage(m: unknown): boolean {
  if (!isObject(m)) return false;
  switch (m["role"]) {
    case "user":
      return isUserContent(m["content"]);
    case "assistant":
      return (
        isString(m["content"]) &&
        optional(m["toolCalls"], (calls) => Array.isArray(calls) && calls.every(isCall))
      );
    case "tool":
      return isString(m["content"]) && isString(m["toolCallId"]);
    default:
      return false;
  }
}

/** A user row's parts: the cards and files of its message, within the message's limits. */
const isRowParts = (parts: unknown) =>
  Array.isArray(parts) &&
  parts.every((part) => isUserPart(part) && part.type !== "text") &&
  isUserContent(parts);

/** A tool row's target: the card's id, number and title. */
const isTarget = (t: unknown) =>
  isObject(t) && isString(t["id"]) && isString(t["number"]) && isString(t["title"]);

/** A refusal as a tool row keeps it: its code, reason and params. */
const isRefusal = (r: unknown) =>
  isObject(r) && isString(r["code"]) && isString(r["reason"]) && isObject(r["params"]);

/** One transcript item, with the fields of its kind. */
function isItem(t: unknown): boolean {
  if (!isObject(t) || !isString(t["id"])) return false;
  switch (t["kind"]) {
    case "user":
      return isString(t["text"]) && optional(t["parts"], isRowParts);
    case "assistant":
      return isString(t["text"]);
    case "notice":
      return NOTICES.has(String(t["notice"])) && optional(t["message"], isString);
    case "bulk":
      return (
        Number.isInteger(t["changes"]) &&
        Number(t["changes"]) > 0 &&
        typeof t["approved"] === "boolean"
      );
    case "tool":
      return (
        isString(t["tool"]) &&
        isString(t["title"]) &&
        STATUSES.has(String(t["status"])) &&
        typeof t["mutating"] === "boolean" &&
        optional(t["target"], isTarget) &&
        optional(t["refusal"], isRefusal) &&
        optional(t["auditId"], isString) &&
        optional(t["undone"], (u) => u === true)
      );
    default:
      return false;
  }
}

/**
 * Whether `data` is a conversation: `messages` (each a known role with that role's fields) and
 * `transcript` (each a known kind with that kind's fields), so the views and the summary can read
 * any item an import or a sync brings.
 */
export function isConversation(data: unknown): data is Conversation {
  if (!isObject(data)) return false;
  const { messages, transcript } = data;
  return (
    Array.isArray(messages) &&
    messages.every(isMessage) &&
    Array.isArray(transcript) &&
    transcript.every(isItem)
  );
}

/** The verdicts of `withinLimit`, per data object (the data is immutable). */
const sized = new WeakMap<object, boolean>();

/** Whether `data` fits the data limit (spec 08-assistant §1), serialised as UTF-8. */
export function withinLimit(data: Conversation): boolean {
  let fits = sized.get(data);
  if (fits === undefined) {
    fits = new TextEncoder().encode(JSON.stringify(data)).length <= MAX_CONVERSATION_BYTES;
    sized.set(data, fits);
  }
  return fits;
}

/** The type's `isValid`: a conversation (`isConversation`) within the data limit. */
export const isAssistantData = (data: unknown): data is Conversation =>
  isConversation(data) && withinLimit(data);
