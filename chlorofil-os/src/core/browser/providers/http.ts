/**
 * The HTTP model provider (spec 08-assistant §5): `POST {baseUrl}/workspaces/{ws}/assistant/turns`
 * (contract/openapi.yaml `createAssistantTurn`) with the backend's auth, the whole conversation,
 * the tools and the context; the `text/event-stream` answer is read through `fetch` streaming
 * (not `EventSource`, which cannot POST) and its `AssistantEvent`s become provider
 * events. The turn ends at `RUN_FINISHED` or `RUN_ERROR`, and the response body is cancelled
 * there (plan decision 115): a stream the backend keeps open never holds the connection. A
 * Problem answer (a 429 `rate-limited` included) ends the turn with its `title`. The backend
 * never runs tools. Also `providerFor`, which turns the mount option into a provider.
 * Browser module: nothing runs at import time; loaded only with the assistant card's full view.
 */
import type {
  AssistantEndpoint,
  AssistantEvent,
  AssistantMessage,
  AssistantOptions,
  ModelProvider,
  TurnRequest,
} from "../../assistant/provider";
import type { components } from "../../contract/openapi";
import { isPlainObject, type JsonValue } from "../../jsonSchema";
import { createHttpClient, problemOf } from "../httpClient";
import { providerResolves } from "./available";

type WireMessage = components["schemas"]["AssistantMessage"];

/** The contract's message shape: tool call arguments as a JSON string. */
function wireMessage(message: AssistantMessage, titles: TurnRequest["cardTitles"]): WireMessage {
  switch (message.role) {
    case "user":
      return {
        role: "user",
        content:
          typeof message.content === "string"
            ? message.content
            : message.content.map((part): components["schemas"]["AssistantContentPart"] => {
                if (part.type === "text") return part;
                if (part.type === "card")
                  return { ...part, title: titles?.get(part.cardId) ?? part.cardId };
                const { id: blobId, mime, size } = part.blob;
                return { type: "file", blobId, mime, size, name: part.name };
              }),
      };
    case "assistant":
      return {
        role: "assistant",
        content: message.content,
        ...(message.toolCalls
          ? {
              toolCalls: message.toolCalls.map((call) => ({
                id: call.id,
                name: call.name,
                arguments: JSON.stringify(call.args),
              })),
            }
          : {}),
      };
    case "tool":
      return { role: "tool", content: message.content, toolCallId: message.toolCallId };
  }
}

/**
 * Each SSE event's `data` (lines joined), parsed as JSON; unparsable events are skipped. Ending
 * the iteration early (or the stream ending) cancels the body's reader.
 */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n?/g, "\n");
      for (let at = buffer.indexOf("\n\n"); at >= 0; at = buffer.indexOf("\n\n")) {
        const data = buffer
          .slice(0, at)
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        buffer = buffer.slice(at + 2);
        if (!data) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          continue;
        }
        yield parsed;
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

const str = (value: unknown) => (typeof value === "string" ? value : "");

/** Parsed tool arguments; text that is not JSON goes to the registry as is (and is refused). */
function argsOf(text: string): JsonValue {
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return text;
  }
}

/**
 * The provider events of one SSE answer. It returns at `RUN_FINISHED` / `RUN_ERROR`, which ends
 * `sseData` and so cancels the body (decision 115); nothing after them is read.
 */
async function* eventsOf(body: ReadableStream<Uint8Array>): AsyncGenerator<AssistantEvent> {
  const calls = new Map<string, { name: string; args: string }>();
  for await (const event of sseData(body)) {
    if (!isPlainObject(event)) continue;
    const id = str(event["toolCallId"]);
    switch (event["type"]) {
      case "TEXT_MESSAGE_CONTENT":
        if (str(event["delta"])) yield { type: "text-delta", text: str(event["delta"]) };
        break;
      case "TOOL_CALL_START":
        calls.set(id, { name: str(event["toolCallName"]), args: "" });
        break;
      case "TOOL_CALL_ARGS": {
        const call = calls.get(id);
        if (call) call.args += str(event["delta"]);
        break;
      }
      case "TOOL_CALL_END": {
        const call = calls.get(id);
        calls.delete(id);
        if (call) yield { type: "tool-call", id, name: call.name, args: argsOf(call.args) };
        break;
      }
      case "RUN_FINISHED": {
        const outcome = event["outcome"];
        yield {
          type: "end",
          reason: outcome === "tool-calls" || outcome === "length" ? outcome : "stop",
        };
        return;
      }
      case "RUN_ERROR": {
        const problem = event["problem"];
        const title = isPlainObject(problem) ? str(problem["title"]) : "";
        yield { type: "end", reason: "error", message: title || "The model call failed" };
        return;
      }
    }
  }
  yield { type: "end", reason: "error", message: "The answer ended early" };
}

/** The provider for an endpoint that serves `createAssistantTurn`. */
export function createHttpProvider(endpoint: AssistantEndpoint): ModelProvider {
  const client = createHttpClient(endpoint);
  return {
    id: "http",
    label: "Backend",
    async *turn({ messages, cardTitles, tools, context, signal }: TurnRequest) {
      const res = await client.request("POST", `${client.wsPath}/assistant/turns`, {
        body: {
          messages: messages.map((m) => wireMessage(m, cardTitles)),
          tools: tools.map(({ name, title, description, inputSchema, annotations }) => ({
            name,
            title,
            description,
            inputSchema,
            annotations,
          })),
          context,
        },
        headers: { Accept: "text/event-stream" },
        signal,
      });
      if (!res.ok) {
        const problem = await problemOf(res);
        yield { type: "end", reason: "error", message: problem.title };
        return;
      }
      const type = res.headers.get("Content-Type") ?? "";
      if (!res.body || !type.startsWith("text/event-stream")) {
        yield { type: "end", reason: "error", message: `Unexpected answer (${type || "no body"})` };
        return;
      }
      yield* eventsOf(res.body);
    },
  };
}

/**
 * The provider of the mount option `assistant` (spec 08-assistant §5), or null: none configured, or
 * `requireFeature` and the backend does not advertise `features.assistant` (or cannot be asked;
 * `providerResolves`, the same answer the shell's offer of the assistant uses).
 */
export async function providerFor(
  options: AssistantOptions | undefined,
): Promise<ModelProvider | null> {
  if (!options || !(await providerResolves(options))) return null;
  return "provider" in options ? options.provider : createHttpProvider(options.endpoint);
}
