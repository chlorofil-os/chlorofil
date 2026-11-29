/**
 * WebMCP edge (spec 07-commands §9, flag `external.webmcp`, decision 264): every
 * tool exposed to `external` is registered with Chrome's imperative WebMCP model context
 * (`document.modelContext`, else `navigator.modelContext`), removed by `AbortSignal`, with Chrome
 * annotations and `outputSchema`. Calls run as caller `external` (so every mutating call confirms,
 * spec 07-commands §4) and pass `client.signal` through to `callTool`. Browser module: it reads
 * `document` and `navigator`.
 */
import type { CommandRegistry, ToolDescriptor, ToolResult } from "../commandTypes";
import type { Flags } from "../flags";
import { isPlainObject, type JsonObject, type JsonValue } from "../jsonSchema";
import { messageOf } from "../refusal";

/** A tool as `registerTool` takes it (Chrome WebMCP imperative API, decision 264). */
export interface ModelContextTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonObject;
  readonly outputSchema?: JsonObject;
  readonly annotations: {
    readonly readOnlyHint: boolean;
    readonly consequentialHint: boolean;
    readonly untrustedContentHint: boolean;
  };
  readonly execute: (
    input: unknown,
    client?: { readonly signal?: AbortSignal },
  ) => Promise<ModelContextResult>;
}

/** What a tool's `execute` resolves to: the MCP tool result. */
export interface ModelContextResult {
  readonly content: readonly { readonly type: "text"; readonly text: string }[];
  readonly structuredContent?: JsonValue;
  readonly isError?: boolean;
}

/** The part of the page's model context the edge uses (decision 264). */
export interface ModelContextLike {
  readonly registerTool: (
    tool: ModelContextTool,
    options?: { readonly signal?: AbortSignal },
  ) => unknown;
}

/** The page's model context, when the browser has one (`document` first, then `navigator`). */
export function pageModelContext(): ModelContextLike | undefined {
  const holder = (target: object) => (target as { modelContext?: ModelContextLike }).modelContext;
  const found =
    (typeof document === "undefined" ? undefined : holder(document)) ??
    (typeof navigator === "undefined" ? undefined : holder(navigator));
  return typeof found?.registerTool === "function" ? found : undefined;
}

/** A finished call as the MCP tool result (a file result keeps its description only). */
function asResult(result: ToolResult): ModelContextResult {
  return {
    content: result.content,
    ...(result.structuredContent === undefined
      ? {}
      : { structuredContent: result.structuredContent }),
    ...(result.isError ? { isError: true } : {}),
  };
}

/** What the model context sees of a tool: a change aborts and re-registers it. */
function keyOf(tool: ToolDescriptor): string {
  const { description, inputSchema, outputSchema, annotations } = tool;
  return JSON.stringify([description, inputSchema, outputSchema ?? null, annotations.readOnlyHint]);
}

/** Parses string input from older Chrome builds; non-objects fall back to `{}` (decision 264). */
function parseInput(input: unknown): JsonValue {
  if (typeof input === "string") {
    try {
      const parsed: unknown = JSON.parse(input);
      return isPlainObject(parsed) ? (parsed as JsonValue) : {};
    } catch {
      return {};
    }
  }
  return isPlainObject(input) ? (input as JsonValue) : {};
}

/** Whether a rejection is a Permissions Policy `NotAllowedError` (decision 264). */
function isNotAllowedError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { readonly name?: unknown }).name === "NotAllowedError"
  );
}

/** Executes one WebMCP tool call as `external`, mapping any throw to an error result. */
async function executeTool(
  registry: CommandRegistry,
  name: string,
  input: unknown,
  client?: { readonly signal?: AbortSignal },
): Promise<ModelContextResult> {
  try {
    const result = await registry.callTool(name, parseInput(input), "external", {
      ...(client?.signal ? { signal: client.signal } : {}),
    });
    return asResult(result);
  } catch (error) {
    return {
      content: [{ type: "text", text: messageOf(error) }],
      isError: true,
    };
  }
}

/** Builds the Chrome `ModelContextTool` view of a registry descriptor (decision 264). */
function toModelContextTool(registry: CommandRegistry, tool: ToolDescriptor): ModelContextTool {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema as unknown as JsonObject,
    ...(tool.outputSchema === undefined
      ? {}
      : { outputSchema: tool.outputSchema as unknown as JsonObject }),
    annotations: {
      readOnlyHint: tool.annotations.readOnlyHint,
      consequentialHint: !tool.annotations.readOnlyHint,
      untrustedContentHint: true,
    },
    execute: (input, client) => executeTool(registry, tool.name, input, client),
  };
}

/**
 * Starts the WebMCP edge for `registry` when `flags["external.webmcp"]` is on (off: nothing, no
 * call to the model context). Without a model context it is a no-op after one console info line.
 * Returns the function that aborts every registration and stops following the list.
 */
export function startWebMcp(
  registry: CommandRegistry,
  flags: Flags,
  context: ModelContextLike | undefined = pageModelContext(),
): () => void {
  if (!flags["external.webmcp"]) return () => undefined;
  if (!context) {
    console.info("ChloroFilOS: WebMCP is not available in this browser; no tools registered.");
    return () => undefined;
  }
  const registered = new Map<
    string,
    { readonly key: string; readonly controller: AbortController }
  >();
  let stopped = false;
  let offList: () => void = () => undefined;
  const remove = (name: string) => {
    const entry = registered.get(name);
    registered.delete(name);
    entry?.controller.abort();
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    offList();
    for (const name of [...registered.keys()]) remove(name);
  };
  const add = (tool: ToolDescriptor) => {
    if (stopped) return;
    const controller = new AbortController();
    registered.set(tool.name, { key: keyOf(tool), controller });
    const entry = toModelContextTool(registry, tool);
    void Promise.resolve()
      .then(() => {
        if (stopped || controller.signal.aborted) return;
        return context.registerTool(entry, { signal: controller.signal });
      })
      .catch((error: unknown) => {
        if (stopped || controller.signal.aborted) return;
        if (isNotAllowedError(error)) {
          stop();
          console.info(
            "ChloroFilOS: WebMCP is disallowed by Permissions Policy; no tools registered.",
          );
          return;
        }
        if (registered.get(tool.name)?.controller === controller) registered.delete(tool.name);
        console.warn(`ChloroFilOS: WebMCP did not take ${tool.name}.`, error);
      });
  };
  const sync = () => {
    if (stopped) return;
    const tools = registry.listTools("external");
    const names = new Set(tools.map((t) => t.name));
    for (const name of [...registered.keys()]) {
      if (!names.has(name)) remove(name);
    }
    for (const tool of tools) {
      const entry = registered.get(tool.name);
      if (entry?.key === keyOf(tool)) continue;
      if (entry) remove(tool.name);
      add(tool);
    }
  };
  offList = registry.onListChanged(sync);
  sync();
  return stop;
}
