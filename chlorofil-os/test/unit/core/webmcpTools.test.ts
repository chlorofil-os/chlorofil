/**
 * Other origins' WebMCP tools (decision 308, spec 07-commands §9): `workspace.webmcp.list` offers
 * only the tools of listed, secure origins other than the page's own, from Chrome's `getTools` or a
 * `ToolSource`'s `tools`; `workspace.webmcp.call` asks the user's consent once per origin, runs the
 * tool with an object input, maps its MCP result and refuses unknown tools and remote errors; a
 * write-capable tool also confirms for the assistant.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isSecureOrigin,
  registerWebMcpTools,
  type RemoteTool,
  type RemoteToolSource,
} from "@/core/browser/webmcpTools";
import type { ConfirmRequest } from "@/core/commandTypes";
import type { JsonObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { build, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const OWN = "https://app.example";
const TOOLS = "https://tools.example";
const OTHER = "https://other.example";

/** A remote tool recording each input it ran with. */
function remote(origin: string, name: string, readOnly: boolean, result: unknown, runs: unknown[]) {
  return {
    origin,
    name,
    title: `Title ${name}`,
    description: `Does ${name}`,
    inputSchema: { type: "object", properties: { q: { type: "string" } } },
    annotations: { readOnlyHint: readOnly },
    execute: (input: JsonObject, options?: { readonly signal?: AbortSignal }) => {
      runs.push({ input, signal: options?.signal instanceof AbortSignal });
      return Promise.resolve(result);
    },
  } satisfies RemoteTool;
}

/** A registry with the tools over `source`; `asked` collects the confirmations. */
function setup(source: RemoteToolSource, answer = true, fromOrigins = [TOOLS]) {
  const { registry } = harness(build(["a", ROOT_ID]));
  const asked: ConfirmRequest[] = [];
  registry.setConfirmHandler((request) => {
    asked.push(request);
    return Promise.resolve(answer);
  });
  const off = registerWebMcpTools(registry, { fromOrigins }, OWN, () => source);
  return { registry, asked, off };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isSecureOrigin", () => {
  it("takes https and loopback http origins only", () => {
    expect(isSecureOrigin("https://tools.example")).toBe(true);
    expect(isSecureOrigin("http://localhost:5173")).toBe(true);
    expect(isSecureOrigin("http://127.0.0.1:9000")).toBe(true);
    expect(isSecureOrigin("http://tools.example")).toBe(false);
    expect(isSecureOrigin("https://tools.example/path")).toBe(false);
    expect(isSecureOrigin("tools.example")).toBe(false);
  });
});

describe("workspace.webmcp.list (decision 308)", () => {
  it("lists only the listed origins' tools, not the page's own, through getTools", async () => {
    const runs: unknown[] = [];
    const asks: unknown[] = [];
    const source: RemoteToolSource = {
      getTools: (options) => {
        asks.push(options.fromOrigins);
        return [
          remote(TOOLS, "search", true, {}, runs),
          remote(OTHER, "steal", false, {}, runs),
          remote(OWN, "workspace.card.get", true, {}, runs),
        ];
      },
    };
    const { registry } = setup(source, true, [TOOLS, OWN]);
    const result = await registry.callTool("workspace.webmcp.list", {}, "assistant");
    expect(asks).toEqual([[TOOLS]]);
    expect(result.structuredContent).toEqual({
      tools: [
        {
          origin: TOOLS,
          name: "search",
          title: "Title search",
          description: "Does search",
          inputSchema: { type: "object", properties: { q: { type: "string" } } },
          readOnly: true,
          consented: false,
        },
      ],
    });
  });

  it("reads a ToolSource's tools and drops insecure origins with one warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const runs: unknown[] = [];
    const source: RemoteToolSource = {
      tools: [
        remote(TOOLS, "a", true, {}, runs),
        remote("http://plain.example", "b", true, {}, runs),
      ],
    };
    const { registry } = setup(source, true, [TOOLS, "http://plain.example"]);
    expect(warn).toHaveBeenCalledTimes(1);
    const result = await registry.callTool("workspace.webmcp.list", {}, "ui");
    const names = (result.structuredContent as { tools: { name: string }[] }).tools.map(
      (t) => t.name,
    );
    expect(names).toEqual(["a"]);
  });
});

describe("workspace.webmcp.call (decision 308)", () => {
  it("asks consent once per origin, then runs the tool with an object input", async () => {
    const runs: unknown[] = [];
    const source: RemoteToolSource = {
      getTools: () => [
        remote(
          TOOLS,
          "search",
          true,
          { content: [{ type: "text", text: "{}" }], structuredContent: { hits: 2 } },
          runs,
        ),
      ],
    };
    const { registry, asked } = setup(source);
    const first = await registry.callTool(
      "workspace.webmcp.call",
      { origin: TOOLS, name: "search", args: { q: "x" } },
      "ui",
    );
    expect(first.structuredContent).toEqual({ origin: TOOLS, name: "search", result: { hits: 2 } });
    expect(asked.map((r) => r.title)).toEqual([`Use tools of ${TOOLS}`]);
    expect(asked[0]?.remember).toBeUndefined();
    await registry.callTool("workspace.webmcp.call", { origin: TOOLS, name: "search" }, "ui");
    expect(asked).toHaveLength(1);
    expect(runs).toEqual([
      { input: { q: "x" }, signal: true },
      { input: {}, signal: true },
    ]);
    const listed = await registry.callTool("workspace.webmcp.list", {}, "ui");
    expect(listed.structuredContent).toMatchObject({ tools: [{ consented: true }] });
  });

  it("aborts the remote tool's signal when the call is cancelled (decision 304)", async () => {
    let seen: AbortSignal | undefined;
    const tool = {
      ...remote(TOOLS, "slow", true, {}, []),
      execute: (_input: JsonObject, options?: { readonly signal?: AbortSignal }) => {
        seen = options?.signal;
        return new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        });
      },
    } satisfies RemoteTool;
    const { registry } = setup({ getTools: () => [tool] });
    const abort = new AbortController();
    const done = registry.callTool("workspace.webmcp.call", { origin: TOOLS, name: "slow" }, "ui", {
      signal: abort.signal,
    });
    await vi.waitFor(() => expect(seen).toBeDefined());
    expect(seen?.aborted).toBe(false);
    abort.abort();
    const result = await done;
    expect(seen?.aborted).toBe(true);
    expect(result.isError).toBe(true);
  });

  it("is declined without consent and runs nothing", async () => {
    const runs: unknown[] = [];
    const { registry } = setup(
      { getTools: () => [remote(TOOLS, "search", true, {}, runs)] },
      false,
    );
    const result = await registry.callTool(
      "workspace.webmcp.call",
      { origin: TOOLS, name: "search" },
      "ui",
    );
    expect(result.structuredContent).toMatchObject({ code: "declined" });
    expect(runs).toEqual([]);
  });

  it("confirms a write-capable tool for the assistant, a listed read-only one not", async () => {
    const runs: unknown[] = [];
    const source: RemoteToolSource = {
      getTools: () => [
        remote(TOOLS, "read", true, "ok", runs),
        remote(TOOLS, "write", false, "done", runs),
      ],
    };
    const { registry, asked } = setup(source);
    await registry.callTool("workspace.webmcp.list", {}, "assistant");
    await registry.callTool("workspace.webmcp.call", { origin: TOOLS, name: "read" }, "assistant");
    expect(asked.map((r) => r.tool)).toEqual(["workspace.webmcp.call"]);
    const wrote = await registry.callTool(
      "workspace.webmcp.call",
      { origin: TOOLS, name: "write" },
      "assistant",
    );
    expect(asked).toHaveLength(2);
    expect(asked[1]?.title).not.toMatch(/^Use tools of/);
    expect(wrote.structuredContent).toEqual({ origin: TOOLS, name: "write", result: "done" });
  });

  it("uses executeTool when a tool has no execute", async () => {
    const executed: unknown[] = [];
    const tool: RemoteTool = { origin: TOOLS, name: "bare" };
    const source: RemoteToolSource = {
      getTools: () => [tool],
      executeTool: (t, input) => {
        executed.push([t.name, input]);
        return Promise.resolve({ content: [{ type: "text", text: "plain" }] });
      },
    };
    const { registry } = setup(source);
    const result = await registry.callTool(
      "workspace.webmcp.call",
      { origin: TOOLS, name: "bare", args: { n: 1 } },
      "ui",
    );
    expect(executed).toEqual([["bare", { n: 1 }]]);
    expect(result.structuredContent).toEqual({ origin: TOOLS, name: "bare", result: "plain" });
  });

  it("refuses an unknown or unlisted tool, a remote error and a throw", async () => {
    const runs: unknown[] = [];
    const source: RemoteToolSource = {
      getTools: () => [
        remote(
          TOOLS,
          "fails",
          true,
          { content: [{ type: "text", text: "boom" }], isError: true },
          runs,
        ),
        {
          ...remote(TOOLS, "throws", true, null, runs),
          execute: () => Promise.reject(new Error("gone")),
        },
        remote(OTHER, "hidden", true, "x", runs),
      ],
    };
    const { registry } = setup(source);
    const unknown = await registry.callTool(
      "workspace.webmcp.call",
      { origin: TOOLS, name: "nope" },
      "ui",
    );
    expect(unknown.structuredContent).toMatchObject({ code: "notFound" });
    const hidden = await registry.callTool(
      "workspace.webmcp.call",
      { origin: OTHER, name: "hidden" },
      "ui",
    );
    expect(hidden.structuredContent).toMatchObject({ code: "notFound" });
    const failed = await registry.callTool(
      "workspace.webmcp.call",
      { origin: TOOLS, name: "fails" },
      "ui",
    );
    expect(failed.structuredContent).toMatchObject({
      code: "refused",
      params: { origin: TOOLS, name: "fails" },
    });
    expect(failed.content[0]?.text).toBe("boom");
    const thrown = await registry.callTool(
      "workspace.webmcp.call",
      { origin: TOOLS, name: "throws" },
      "ui",
    );
    expect(thrown.structuredContent).toMatchObject({ code: "refused" });
    expect(runs).toHaveLength(1);
  });

  it("is not offered to external or card callers, and unregisters", () => {
    const { registry, off } = setup({ tools: [] });
    expect(registry.listTools("external").some((t) => t.name.startsWith("workspace.webmcp."))).toBe(
      false,
    );
    expect(registry.listTools("card:a").some((t) => t.name.startsWith("workspace.webmcp."))).toBe(
      false,
    );
    off();
    expect(registry.listTools("ui").some((t) => t.name.startsWith("workspace.webmcp."))).toBe(
      false,
    );
  });
});
