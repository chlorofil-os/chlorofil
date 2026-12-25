/**
 * The tool permission matrix (spec 07-commands §4.3, decision 273): cells follow the caller rules
 * of §4 and the pre-approval order of §4.1, `confirmWhen` tools show `asksSometimes`, rows group
 * by what a tool works on, and the registry's `toolPermissions` reads its live approvals.
 */
import { describe, expect, it } from "vitest";
import { createCommandRegistry } from "@/core/commands";
import type { AutoAllowPolicy, ToolDescriptor } from "@/core/commandTypes";
import { ROOT_ID } from "@/core/model";
import { createStore } from "@/core/store";
import { registerCardTools } from "@/core/tools/cardTools";
import {
  type PermissionApprovals,
  type PermissionTool,
  type ToolPermissionRow,
  toolGroup,
  toolGroupRank,
  toolPermissionRows,
} from "@/core/toolPermissions";
import { reducer } from "@/core/workspace";
import { build } from "./fixtures";

/** A descriptor with the given kind and exposure. */
function tool(
  name: string,
  kind: "read" | "write" | "destructive",
  exposedTo: ToolDescriptor["exposedTo"],
  confirmWhen = false,
): PermissionTool {
  return {
    confirmWhen,
    descriptor: {
      name,
      title: name,
      description: name,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: {
        readOnlyHint: kind === "read",
        destructiveHint: kind === "destructive",
        idempotentHint: kind === "read",
      },
      exposedTo,
    },
  };
}

const AGENTS: ToolDescriptor["exposedTo"] = ["ui", "assistant", "external"];

const TOOLS = [
  tool("workspace.card.get", "read", AGENTS),
  tool("workspace.card.rename", "write", AGENTS),
  tool("workspace.card.delete", "destructive", AGENTS),
  tool("workspace.card.archive", "write", ["ui", "assistant"]),
  tool("workspace.notify", "write", AGENTS, true),
  tool("card.note.append", "write", [...AGENTS, "iframe"]),
  tool("ui.theme.set", "write", ["ui"]),
];

const NONE: PermissionApprovals = { policy: undefined, session: new Set(), always: [] };

/** The cell of `name` for `caller` in `rows`. */
function cell(
  rows: readonly ToolPermissionRow[],
  name: string,
  caller: "external" | "assistant" | "iframe" | "card",
) {
  return rows.find((r) => r.tool === name)?.cells[caller];
}

describe("toolPermissionRows", () => {
  it("applies the caller rules: external asks for every write, the others for destructive tools", () => {
    const rows = toolPermissionRows(TOOLS, NONE);
    expect(cell(rows, "workspace.card.get", "external")).toEqual({ state: "runs" });
    expect(cell(rows, "workspace.card.rename", "external")).toEqual({
      state: "asks",
      key: "external:workspace.card.rename",
    });
    expect(cell(rows, "workspace.card.rename", "assistant")).toEqual({ state: "runs" });
    expect(cell(rows, "workspace.card.delete", "external")).toEqual({ state: "asksEveryTime" });
    expect(cell(rows, "workspace.card.delete", "assistant")).toEqual({ state: "asksEveryTime" });
  });

  it("marks tools a caller is not offered hidden and leaves out tools only ui sees", () => {
    const rows = toolPermissionRows(TOOLS, NONE);
    expect(cell(rows, "workspace.card.archive", "external")).toEqual({ state: "hidden" });
    expect(cell(rows, "card.note.append", "iframe")).toEqual({ state: "runs" });
    expect(cell(rows, "card.note.append", "card")).toEqual({ state: "hidden" });
    expect(cell(rows, "workspace.notify", "card")).toEqual({ state: "asksSometimes" });
    expect(rows.some((r) => r.tool === "ui.theme.set")).toBe(false);
  });

  it("shows confirmWhen tools as asksSometimes where the caller would otherwise run them", () => {
    const rows = toolPermissionRows(TOOLS, NONE);
    expect(cell(rows, "workspace.notify", "assistant")).toEqual({ state: "asksSometimes" });
    expect(cell(rows, "workspace.notify", "external")).toEqual({
      state: "asks",
      key: "external:workspace.notify",
    });
  });

  it("reads approvals in the order policy, session, always, never remembering a destructive one", () => {
    const policy: AutoAllowPolicy = {
      allow: [{ caller: "assistant", tools: ["workspace.card.delete"] }],
    };
    const rows = toolPermissionRows(TOOLS, {
      policy,
      session: new Set(["external:workspace.card.rename", "external:workspace.card.delete"]),
      always: ["external:card.note.append", "external:workspace.card.rename"],
    });
    expect(cell(rows, "workspace.card.rename", "external")).toEqual({
      state: "session",
      key: "external:workspace.card.rename",
    });
    expect(cell(rows, "card.note.append", "external")).toEqual({
      state: "always",
      key: "external:card.note.append",
    });
    expect(cell(rows, "workspace.card.delete", "external")).toEqual({ state: "asksEveryTime" });
    expect(cell(rows, "workspace.card.delete", "assistant")).toEqual({ state: "policy" });
  });

  it("applies a wildcard policy rule", () => {
    const rows = toolPermissionRows(TOOLS, {
      ...NONE,
      policy: { allow: [{ caller: "external", tools: "*" }] },
    });
    expect(cell(rows, "workspace.card.rename", "external")).toEqual({ state: "policy" });
    expect(cell(rows, "workspace.card.delete", "external")).toEqual({ state: "policy" });
  });

  it("sorts by group, then title", () => {
    const rows = toolPermissionRows(TOOLS, NONE);
    expect(rows.map((r) => r.tool)).toEqual([
      "workspace.card.get",
      "workspace.card.rename",
      "card.note.append",
      "workspace.card.archive",
      "workspace.card.delete",
      "workspace.notify",
    ]);
  });
});

describe("toolGroup", () => {
  it("groups by what a tool works on and card actions by their type", () => {
    expect(toolGroup("workspace.search")).toBe("find");
    expect(toolGroup("workspace.watch")).toBe("find");
    expect(toolGroup("workspace.card.create")).toBe("items");
    expect(toolGroup("workspace.card.delete")).toBe("trash");
    expect(toolGroup("workspace.card.history.restore")).toBe("history");
    expect(toolGroup("card.trash.setRetention")).toBe("trash");
    expect(toolGroup("card.note.append")).toBe("type:note");
    expect(toolGroup("ui.notify")).toBe("notices");
    expect(toolGroup("ui.theme.set")).toBe("navigation");
    expect(toolGroup("workspace.directory.list")).toBe("workspaces");
    expect(toolGroup("something.else")).toBe("other");
  });

  it("places card-type groups after items and other last", () => {
    expect(toolGroupRank("items")).toBeLessThan(toolGroupRank("type:note"));
    expect(toolGroupRank("type:note")).toBeLessThan(toolGroupRank("trash"));
    expect(toolGroupRank("other")).toBeGreaterThan(toolGroupRank("workspaces"));
  });
});

describe("registry.toolPermissions", () => {
  it("covers every tool external sees and follows session and always approvals", () => {
    const store = createStore(reducer, build(["a", ROOT_ID]));
    const registry = createCommandRegistry(store);
    registerCardTools(registry, { copyLink: () => Promise.resolve({ url: "", copied: false }) });
    const external = registry.listTools("external").map((t) => t.name);
    const rows = registry.toolPermissions();
    expect(
      rows
        .filter((r) => r.cells.external.state !== "hidden")
        .map((r) => r.tool)
        .sort(),
    ).toEqual([...external].sort());
    expect(rows.filter((r) => r.group === "other")).toEqual([]);

    registry.setSessionApproval("external:workspace.card.rename", true);
    store.dispatch({ type: "setToolApproval", key: "external:workspace.card.move", allowed: true });
    const after = registry.toolPermissions();
    expect(cell(after, "workspace.card.rename", "external")?.state).toBe("session");
    expect(cell(after, "workspace.card.move", "external")?.state).toBe("always");
  });
});
