/**
 * The built-in note type's framework-free half (spec 02-card-types §4): its data (plain or rich
 * text, decision 168), the text helpers its views share, and `noteDefinition`, the definition
 * without views that the React and the Web Components built-ins complete (decision 177).
 */
import {
  type CardRef,
  cardAction,
  type CardTypeDef,
  DESTRUCTIVE,
  isCardRef,
  isPlainObject,
  MUTATING,
} from "@/core";
import { numberedTitle } from "./numberedTitle";

/** The built-in note type's name (spec 02-card-types §4). */
export const NOTE_TYPE = "note";

/**
 * Rich text (spec 03-views §1.6, decision 168): text runs and reference tokens `{ ref }` in reading
 * order. Plain JSON, so backlinks, copies and the read provision see the references.
 */
export type RichText = readonly (string | CardRef)[];

/**
 * A note's text (spec 02-card-types §4): plain text, or rich text holding reference tokens, at most
 * `NOTE_MAX_LENGTH` characters in its edited form (`plainText`).
 */
export interface NoteData {
  readonly text: string | RichText;
}

export const NOTE_MAX_LENGTH = 100_000;

/** A token as the note's editor writes it: `[[<card id>]]`. */
const TOKEN =
  /\[\[((?:root)|(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))\]\]/gi;

/** The text as the editor shows it: reference tokens as `[[<card id>]]`. */
export function plainText(text: string | RichText): string {
  return typeof text === "string"
    ? text
    : text.map((part) => (typeof part === "string" ? part : `[[${part.ref}]]`)).join("");
}

/** The note text the editor's `value` makes: plain text without tokens, else rich text. */
export function richText(value: string): string | RichText {
  const parts: (string | CardRef)[] = [];
  let at = 0;
  for (const match of value.matchAll(TOKEN)) {
    const index = match.index;
    if (index > at) parts.push(value.slice(at, index));
    parts.push({ ref: match[1] ?? "" });
    at = index + match[0].length;
  }
  if (parts.length === 0) return value;
  if (at < value.length) parts.push(value.slice(at));
  return parts;
}

/** The text for summaries and search: each reference token as `@card`. */
export function readableText(text: string | RichText): string {
  return typeof text === "string"
    ? text
    : text.map((part) => (typeof part === "string" ? part : "@card")).join("");
}

export function isNoteData(data: unknown): data is NoteData {
  if (!isPlainObject(data)) return false;
  const text = data["text"];
  if (typeof text === "string") return text.length <= NOTE_MAX_LENGTH;
  return (
    Array.isArray(text) &&
    text.every((part) => typeof part === "string" || isCardRef(part)) &&
    plainText(text).length <= NOTE_MAX_LENGTH
  );
}

const SUMMARY_LENGTH = 140;

/**
 * The summary text (spec 02-card-types §3, ≤ 140 characters): the whole note, or its start cut at
 * the last word boundary that leaves room for "…" (mid-word only when the first 139 characters hold
 * none after the 100th).
 */
function excerpt(text: string): string {
  if (text.length <= SUMMARY_LENGTH) return text;
  const head = text.slice(0, SUMMARY_LENGTH - 1);
  const atWord = head.replace(/\s+\S*$/, "");
  return `${atWord.length >= 100 ? atWord : head.trimEnd()}…`;
}

const TEXT_ARGS = {
  type: "object",
  properties: { text: { type: "string", minLength: 1, maxLength: NOTE_MAX_LENGTH } },
  required: ["text"],
  additionalProperties: false,
} as const;

const LENGTH_OUTPUT = {
  type: "object",
  properties: { length: { type: "integer", minimum: 0 } },
  required: ["length"],
} as const;

/**
 * `added` after `text`, with one newline between them unless `text` is empty, `text` ends or
 * `added` starts with whitespace.
 */
function joinText(text: string, added: string): string {
  return text === "" || /\s$/.test(text) || /^\s/.test(added) ? text + added : `${text}\n${added}`;
}

/** Refuses a result over the limit instead of cutting the user's text. */
function withText(text: string | RichText) {
  const length = plainText(text).length;
  if (length > NOTE_MAX_LENGTH) {
    throw new Error(`The note would be longer than ${NOTE_MAX_LENGTH} characters`);
  }
  return { data: { text }, result: { length } };
}

/** `added` after the note's text, plain or rich (the last text run grows, tokens stay). */
function appendText(text: string | RichText, added: string): string | RichText {
  if (typeof text === "string") return joinText(text, added);
  const last = text.at(-1);
  return typeof last === "string"
    ? [...text.slice(0, -1), joinText(last, added)]
    : [...text, joinText(plainText(text), added).slice(plainText(text).length)];
}

/**
 * The built-in `note` without its views (spec 02-card-types §4): plain text, or rich text with
 * reference tokens (spec 03-views §1.6, decision 168), no children. The thumbnail shows the first
 * 140 characters from the summary (a token as `@card`); the full view is a textarea saved through
 * `ctx.setData` on every input (plan decision 71), tokens written `[[<card id>]]`, with the text
 * and the tokens' inline tiles (`ctx.renderTile`) under it. `append` and `replace` (spec
 * 07-commands §5) edit it without the view. A new one is named "Note <k>" (spec 02-card-types §6).
 */
export const noteDefinition: Omit<CardTypeDef<NoteData>, "views"> = {
  type: NOTE_TYPE,
  label: "Note",
  icon: { name: "sticky-note" },
  defaultData: () => ({ text: "" }),
  isValid: isNoteData,
  acceptsChildren: false,
  suggestTitle: (ctx) => numberedTitle(ctx, NOTE_TYPE, "Note"),
  summarize: (data) => ({ text: excerpt(readableText(data.text)) }),
  describe: (data) => readableText(data.text),
  actions: {
    append: cardAction({
      title: "Append to note",
      description:
        "Adds text to the end of a note, on a new line unless the note is empty or either side already has whitespace at the join.",
      inputSchema: TEXT_ARGS,
      outputSchema: LENGTH_OUTPUT,
      annotations: MUTATING,
      run: (data: NoteData, { text }) => withText(appendText(data.text, text)),
    }),
    replace: cardAction({
      title: "Replace note text",
      description: "Replaces the whole text of a note.",
      inputSchema: TEXT_ARGS,
      outputSchema: LENGTH_OUTPUT,
      annotations: { ...DESTRUCTIVE, idempotentHint: true },
      run: (data: NoteData, { text }) =>
        text === data.text ? { data, result: { length: text.length } } : withText(text),
    }),
  },
};
