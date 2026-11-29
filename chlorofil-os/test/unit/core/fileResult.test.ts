/**
 * File results (spec 07-commands §2, decision 167): a handler that returns `{ file }` gives a
 * result with `file` and `structuredContent` `{ file: { name, mime, size, text? } }`, through
 * `callTool` and `callToolSync`, to `onToolCalled` observers too; anything else stays JSON.
 */
import { describe, expect, it } from "vitest";
import { createCommandRegistry } from "@/core/commands";
import type { ToolCall } from "@/core/commandTypes";
import { isPlainObject } from "@/core/jsonSchema";
import { createStore } from "@/core/store";
import { fileResult, isToolFile } from "@/core/toolResults";
import { initialState, reducer } from "@/core/workspace";

const NO_ARGS = { type: "object", properties: {}, additionalProperties: false } as const;
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true } as const;

function setup() {
  const registry = createCommandRegistry(createStore(reducer, initialState));
  registry.register({
    name: "test.text",
    title: "Text file",
    description: "Returns a text file.",
    inputSchema: NO_ARGS,
    annotations: READ,
    exposedTo: ["ui", "assistant"],
    sync: true,
    handler: () => ({ file: { name: "a.csv", mime: "text/csv", text: "é,b\r\n" } }),
  });
  registry.register({
    name: "test.blob",
    title: "Blob file",
    description: "Returns a binary file.",
    inputSchema: NO_ARGS,
    annotations: READ,
    exposedTo: ["ui"],
    handler: () =>
      Promise.resolve({
        file: {
          name: "b.bin",
          mime: "application/octet-stream",
          blob: new Blob([new Uint8Array(5)]),
        },
      }),
  });
  registry.register({
    name: "test.json",
    title: "Looks like a file",
    description: "Returns JSON with a file member.",
    inputSchema: NO_ARGS,
    annotations: READ,
    exposedTo: ["ui"],
    sync: true,
    handler: () => ({ file: "not one", other: 1 }),
  });
  return registry;
}

describe("isToolFile", () => {
  it("accepts exactly { file } with name, mime and text or a Blob", () => {
    expect(isToolFile({ file: { name: "a", mime: "text/plain", text: "" } })).toBe(true);
    expect(isToolFile({ file: { name: "a", mime: "x/y", blob: new Blob([]) } })).toBe(true);
    expect(isToolFile({ file: { name: "a", mime: "x/y" } })).toBe(false);
    expect(isToolFile({ file: { name: "a", mime: "x/y", text: "" }, more: 1 })).toBe(false);
    expect(isToolFile({ file: { name: "a", mime: "x/y", blob: "bytes" } })).toBe(false);
    expect(isToolFile(null)).toBe(false);
  });
});

describe("file results", () => {
  it("a text file: file, its description with the text and its UTF-8 size, JSON content", () => {
    const result = setup().callToolSync("test.text", {}, "ui");
    expect(result.isError).toBeUndefined();
    expect(result.file).toEqual({ name: "a.csv", mime: "text/csv", text: "é,b\r\n" });
    expect(result.structuredContent).toEqual({
      file: { name: "a.csv", mime: "text/csv", size: 6, text: "é,b\r\n" },
    });
    expect(JSON.parse(result.content[0]?.text ?? "")).toEqual(result.structuredContent);
  });

  it("a Blob file: its size, no text; observers get the file", async () => {
    const registry = setup();
    const seen: ToolCall[] = [];
    registry.onToolCalled((call) => seen.push(call));
    const result = await registry.callTool("test.blob", {}, "ui");
    expect(result.file?.blob).toBeInstanceOf(Blob);
    const content = result.structuredContent;
    const file = isPlainObject(content) ? content["file"] : undefined;
    expect(file).toEqual({ name: "b.bin", mime: "application/octet-stream", size: 5 });
    expect(seen[0]?.result.file?.name).toBe("b.bin");
  });

  it("JSON with a file member is no file", () => {
    const result = setup().callToolSync("test.json", {}, "ui");
    expect(result.file).toBeUndefined();
    expect(result.structuredContent).toEqual({ file: "not one", other: 1 });
  });

  it("fileResult builds the same shape", () => {
    const result = fileResult({ name: "n.txt", mime: "text/plain", text: "abc" });
    expect(result.structuredContent).toEqual({
      file: { name: "n.txt", mime: "text/plain", size: 3, text: "abc" },
    });
  });
});
