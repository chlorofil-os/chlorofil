/**
 * Tool errors and result builders (spec 07-commands §2): the errors a handler or the registry
 * throws, and the MCP-shaped results the registry returns for text, refusals and failures.
 */
import type { ToolFile, ToolFileData, ToolResult } from "./commandTypes";
import { isPlainObject, type JsonObject, type JsonValue } from "./jsonSchema";
import { isRefusal, messageOf, type Refusal, refusalContent, refuse } from "./refusal";

/**
 * Business-logic failure inside a handler: becomes `isError: true` with the reason as text and
 * the refusal's code and params in `structuredContent`. Internal to handlers: no caller of the
 * registry ever sees it thrown.
 */
export class ToolError extends Error {
  override readonly name = "ToolError";
  readonly refusal: Refusal;
  constructor(refusal: Refusal) {
    super(refusal.reason);
    this.refusal = refusal;
  }
}

/** `value`, for a handler: a refusal is thrown as its `ToolError`. */
export function must<T>(value: T | Refusal): T {
  if (isRefusal(value)) throw new ToolError(value);
  return value;
}

/**
 * A mutating call made while the workspace store notifies its listeners (or runs its reducer).
 * The store would queue the tool's dispatches until the pass ends, so the call would look
 * rejected and then apply unlogged: a programming error, so it throws instead of returning.
 */
export class ReentrantCallError extends Error {
  override readonly name = "ReentrantCall";
  constructor(tool: string) {
    super(`${tool} was called from inside a workspace store listener; call tools from events`);
  }
}

/** Unknown tool: a protocol error (JSON-RPC -32602 at an edge), not a tool result. */
export class ToolNotFoundError extends Error {
  override readonly name = "ToolNotFound";
  constructor(tool: string) {
    super(`Unknown tool ${tool}`);
  }
}

export function textResult(text: string, isError: boolean, structured?: JsonValue): ToolResult {
  return {
    content: [{ type: "text", text }],
    ...(structured === undefined ? {} : { structuredContent: structured }),
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Whether a handler's return value is a file (decision 167): exactly `{ file }`, the file with a
 * string `name` and `mime` and either `text` (a string) or `blob` (a `Blob`).
 */
export function isToolFile(value: unknown): value is ToolFile {
  if (!isPlainObject(value) || Object.keys(value).length !== 1) return false;
  const file = value["file"];
  if (!isPlainObject(file) || typeof file["name"] !== "string") return false;
  if (typeof file["mime"] !== "string") return false;
  if (typeof file["text"] === "string") return file["blob"] === undefined;
  return typeof Blob !== "undefined" && file["blob"] instanceof Blob;
}

/** The size of `file` in bytes (text as UTF-8). */
export function fileSize(file: ToolFileData): number {
  return file.blob ? file.blob.size : new TextEncoder().encode(file.text).length;
}

/**
 * The result of a tool that returned `file` (decision 167): `structuredContent` `{ file: { name,
 * mime, size, text? } }` (the text of a text file, so a model reads it), its JSON as the content.
 */
export function fileResult(file: ToolFileData): ToolResult {
  const { name, mime } = file;
  const described = {
    file: {
      name,
      mime,
      size: fileSize(file),
      ...(file.text === undefined ? {} : { text: file.text }),
    },
  };
  return { ...textResult(JSON.stringify(described), false, described), file };
}

/**
 * Anything but a `ToolError` is a bug, not a business failure; still a tool result, so a model
 * can carry on.
 */
export function errorResult(error: unknown): ToolResult {
  if (error instanceof ToolError) return refusalResult(error.refusal);
  console.error(error);
  const message = messageOf(error);
  return refusalResult(refuse("failed", message, { message }));
}

/** An error result for `refusal`; `extra` joins its `structuredContent`. */
export function refusalResult(refusal: Refusal, extra?: JsonObject): ToolResult {
  return textResult(refusal.reason, true, { ...refusalContent(refusal), ...extra });
}
