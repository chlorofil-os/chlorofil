/**
 * Other origins' WebMCP tools (spec 07-commands §9, decision 308): the consumer side of WebMCP,
 * behind the mount option `webmcpTools: { fromOrigins, source? }`. The tools other origins expose
 * to this page come from the page model context's `getTools({ fromOrigins })` (Chrome), else its
 * `tools` array (a WebMCP `ToolSource`), else the host's `source`; only tools of a listed, secure
 * origin other than the page's own count. `workspace.webmcp.list` lists them and
 * `workspace.webmcp.call` runs one, the first call to an origin in a session behind the user's
 * consent (`registry.confirm`). Browser module: it reads `document`, `navigator` and `location`
 * only when called.
 */
import type { CommandRegistry, ToolEnv } from "../commandTypes";
import { isPlainObject, type JsonObject, type JsonValue } from "../jsonSchema";
import { messageOf, refuse } from "../refusal";
import { ToolError } from "../toolResults";
import { MUTATING, READ_ONLY } from "../tools/common";

/** A tool another origin exposes, as the WebMCP `Tool` interface gives it. */
export interface RemoteTool {
  readonly name: string;
  readonly origin: string;
  readonly title?: string;
  readonly description?: string;
  readonly inputSchema?: unknown;
  readonly annotations?: { readonly readOnlyHint?: boolean } | null;
  readonly execute?: (
    input: JsonObject,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<unknown>;
}

/** Where the tools come from: Chrome's `getTools` / `executeTool`, or a `ToolSource`'s `tools`. */
export interface RemoteToolSource {
  readonly getTools?: (options: {
    readonly fromOrigins: readonly string[];
  }) => readonly RemoteTool[] | Promise<readonly RemoteTool[]>;
  readonly tools?: readonly RemoteTool[];
  readonly executeTool?: (
    tool: RemoteTool,
    input: JsonObject,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<unknown>;
}

/** The mount option `webmcpTools` (decision 308). */
export interface WebMcpToolsOptions {
  /** The origins whose tools this page uses (WebMCP `fromOrigins`); secure origins only. */
  readonly fromOrigins: readonly string[];
  /** A source to read instead of the page model context. */
  readonly source?: RemoteToolSource;
}

/** The page model context when it offers other origins' tools (`document` first). */
export function pageToolSource(): RemoteToolSource | undefined {
  const holder = (target: object) => (target as { modelContext?: RemoteToolSource }).modelContext;
  const found =
    (typeof document === "undefined" ? undefined : holder(document)) ??
    (typeof navigator === "undefined" ? undefined : holder(navigator));
  if (!found) return undefined;
  return typeof found.getTools === "function" || Array.isArray(found.tools) ? found : undefined;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Whether `origin` is a serialized secure origin (`https:`, or `http:` on a loopback host). */
export function isSecureOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
}

/** A remote result as JSON: MCP-shaped results by their parts, anything else cloned. */
function remoteOutcome(raw: unknown): { readonly error?: string; readonly value: JsonValue } {
  if (isPlainObject(raw) && Array.isArray(raw["content"])) {
    const text = (raw["content"] as unknown[])
      .map((part) =>
        isPlainObject(part) && typeof part["text"] === "string" ? part["text"] : undefined,
      )
      .filter((part): part is string => part !== undefined)
      .join("\n");
    if (raw["isError"] === true) return { error: text || "The tool failed", value: null };
    return {
      value: raw["structuredContent"] === undefined ? text : asJson(raw["structuredContent"]),
    };
  }
  return { value: asJson(raw) };
}

/** `value` as JSON (a value JSON cannot hold becomes its string form). */
function asJson(value: unknown): JsonValue {
  if (value === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(value)) as JsonValue;
  } catch {
    return typeof value === "string" ? value : null;
  }
}

const ORIGIN = { type: "string", minLength: 1, maxLength: 200 } as const;

/**
 * Registers `workspace.webmcp.list` and `.call` over `options` (decision 308); returns the
 * function that unregisters them and aborts the calls still running. Origins that are not secure
 * are dropped with one console warning.
 */
export function registerWebMcpTools(
  registry: CommandRegistry,
  options: WebMcpToolsOptions,
  ownOrigin: string | undefined = typeof location === "undefined" ? undefined : location.origin,
  pageSource: () => RemoteToolSource | undefined = pageToolSource,
): () => void {
  const allowed = options.fromOrigins.filter(isSecureOrigin);
  const dropped = options.fromOrigins.filter((origin) => !isSecureOrigin(origin));
  if (dropped.length > 0) {
    console.warn("ChloroFilOS: webmcpTools.fromOrigins takes secure origins only.", dropped);
  }
  const origins = new Set(allowed.filter((origin) => origin !== ownOrigin));
  const consents = new Set<string>();
  const readOnly = new Map<string, boolean>();
  const running = new AbortController();
  const source = () => options.source ?? pageSource();

  const remoteTools = async (): Promise<RemoteTool[]> => {
    const from = source();
    if (!from) return [];
    let listed: readonly RemoteTool[];
    try {
      listed =
        typeof from.getTools === "function"
          ? await from.getTools({ fromOrigins: [...origins] })
          : (from.tools ?? []);
    } catch (error) {
      throw new ToolError(refuse("refused", messageOf(error), { message: messageOf(error) }));
    }
    const tools = (Array.isArray(listed) ? listed : []).filter(
      (tool: unknown): tool is RemoteTool =>
        typeof tool === "object" &&
        tool !== null &&
        typeof (tool as RemoteTool).name === "string" &&
        typeof (tool as RemoteTool).origin === "string" &&
        origins.has((tool as RemoteTool).origin),
    );
    for (const tool of tools) {
      readOnly.set(`${tool.origin} ${tool.name}`, tool.annotations?.readOnlyHint === true);
    }
    return tools;
  };

  const consent = async (origin: string, request: JsonObject, env: ToolEnv) => {
    if (consents.has(origin)) return true;
    const ok = await registry.confirm({
      tool: "workspace.webmcp.call",
      title: `Use tools of ${origin}`,
      caller: env.caller,
      args: request,
    });
    if (ok) consents.add(origin);
    return ok;
  };

  const offs = [
    registry.register({
      name: "workspace.webmcp.list",
      title: "List other sites' tools",
      description:
        "Lists the WebMCP tools other sites (origins) expose to this page: origin, name, title, description, inputSchema, readOnly, and whether the user already consented to that origin this session. Run one with workspace.webmcp.call.",
      inputSchema: {
        type: "object",
        properties: { origin: ORIGIN },
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant"],
      handler: async ({ origin }): Promise<JsonObject> => {
        const tools = (await remoteTools()).filter(
          (t) => origin === undefined || t.origin === origin,
        );
        return {
          tools: tools.map((t) => ({
            origin: t.origin,
            name: t.name,
            title: t.title === undefined || t.title === "" ? t.name : t.title,
            description: t.description ?? "",
            inputSchema: isPlainObject(t.inputSchema)
              ? asJson(t.inputSchema)
              : { type: "object", properties: {} },
            readOnly: t.annotations?.readOnlyHint === true,
            consented: consents.has(t.origin),
          })),
        };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.webmcp.call",
      title: "Use another site's tool",
      description:
        "Runs a WebMCP tool another site (origin) exposes to this page, with args as its inputSchema asks. The user consents once per origin and session; a tool that is not read-only also confirms. Returns { origin, name, result }.",
      inputSchema: {
        type: "object",
        properties: {
          origin: ORIGIN,
          name: { type: "string", minLength: 1, maxLength: 200 },
          args: { type: "object" },
        },
        required: ["origin", "name"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      confirmWhen: ({ origin, name }) => readOnly.get(`${origin} ${name}`) !== true,
      handler: async ({ origin, name, args }, env): Promise<JsonObject> => {
        const tool = (await remoteTools()).find((t) => t.origin === origin && t.name === name);
        if (!tool) {
          throw new ToolError(refuse("notFound", "No such tool of that origin", { origin, name }));
        }
        const input: JsonObject = isPlainObject(args) ? args : {};
        if (!(await consent(origin, { origin, name, args: input }, env))) {
          throw new ToolError(refuse("declined", "declined by user", { origin }));
        }
        const from = source();
        const signal = env.signal ? AbortSignal.any([running.signal, env.signal]) : running.signal;
        let raw: unknown;
        try {
          if (typeof tool.execute === "function") {
            raw = await tool.execute(input, { signal });
          } else if (typeof from?.executeTool === "function") {
            raw = await from.executeTool(tool, input, { signal });
          } else {
            throw new Error("The tool cannot be run from this page");
          }
        } catch (error) {
          throw new ToolError(refuse("refused", messageOf(error), { origin, name }));
        }
        const outcome = remoteOutcome(raw);
        if (outcome.error !== undefined) {
          throw new ToolError(refuse("refused", outcome.error, { origin, name }));
        }
        return { origin, name, result: outcome.value };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),
  ];
  return () => {
    running.abort();
    for (const off of offs) off();
  };
}
