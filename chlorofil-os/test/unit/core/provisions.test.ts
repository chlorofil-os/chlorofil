/**
 * Card types reach the provision tools (decision 111, spec 03-views §1, 07-commands §4): caller
 * `card:<id>` sees only the allow-list, is scoped to its own card (`cardId` defaults to it, another
 * is `outsideScope`) and confirms as an app frame does; an app frame sees its type's tools and the
 * allow-list. A tool's `confirmWhen` (e.g. `workspace.notify` to the whole workspace) adds
 * confirmation for every caller but `ui`. Stub tools stand in for the shell's notify tools. Private
 * data paths (decision 165) stay out of what `summarize` and `locked` see and refuse a lower
 * grant's write.
 */
import { describe, expect, it } from "vitest";
import { writeProblem } from "@/core/access";
import { createAuditLog, parseAuditLog } from "@/core/audit";
import { callerKind, PROVISION_TOOLS, visibleTo, withOwnCard } from "@/core/callerPolicy";
import type { Caller, ToolEnv } from "@/core/commandTypes";
import { createCommandRegistry } from "@/core/commands";
import { contextBuilderFor } from "@/core/context";
import { isPlainObject, type JsonValue } from "@/core/jsonSchema";
import { hiddenPaths, stripPaths } from "@/core/privatePaths";
import { isRefusal } from "@/core/refusal";
import { ROOT_ID, SAVED_STATUS } from "@/core/model";
import { registerCardType } from "@/core/registry";
import { selectLocked, selectSummary } from "@/core/selectors";
import { createStore } from "@/core/store";
import { CARD_ID, DESTRUCTIVE, MUTATING, READ_ONLY } from "@/core/tools/common";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { reducer } from "@/core/workspace";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

/**
 * The `vault` test type: `/secret` is private; locked while its data shows a `secret` or `shut`,
 * and its summary tells whether it saw a `secret`.
 */
const VAULT_TYPE = "vault";

registerCardType<Readonly<Record<string, unknown>>>({
  type: VAULT_TYPE,
  label: "Vault",
  icon: { name: "lock" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: false,
  privatePaths: [{ path: "/secret", level: "owner" }],
  locked: (data) => data["secret"] !== undefined || data["shut"] === true,
  summarize: (data) => ({ facts: { sawSecret: data["secret"] !== undefined } }),
  views: { thumbnail: VIEW, full: VIEW },
});

/** What a stub tool saw: its arguments, caller and scope. */
interface Seen {
  readonly tool: string;
  readonly args: unknown;
  readonly caller: Caller;
  readonly scope: string | undefined;
}

/**
 * A registry over cards `a` (with child `a1`) and `b`, the workspace tools and the stub provisions.
 */
function setup() {
  const store = createStore(reducer, build(["a", ROOT_ID], ["a1", "a"], ["b", ROOT_ID]));
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, { audit });
  registerWorkspaceTools(registry, {
    audit,
    copyLink: () => Promise.resolve({ url: "", copied: false }),
    history: {
      back: () => undefined,
      forward: () => undefined,
      canGoBack: () => false,
      canGoForward: () => false,
    },
  });
  const seen: Seen[] = [];
  const record = (tool: string, args: unknown, env: ToolEnv) => {
    seen.push({ tool, args, caller: env.caller, scope: env.scope });
    return { ok: true };
  };
  registry.register({
    name: "workspace.notify",
    title: "Notify",
    description: "Stub.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        cardId: CARD_ID,
        recipients: {
          type: "object",
          properties: { workspace: { type: "boolean" } },
          additionalProperties: false,
        },
      },
      required: ["text"],
      additionalProperties: false,
    },
    annotations: MUTATING,
    exposedTo: ["ui", "assistant", "external"],
    confirmWhen: ({ recipients }) => recipients?.workspace === true,
    handler: (args, env) => record("workspace.notify", args, env),
  });
  registry.register({
    name: "workspace.notify.batch",
    title: "Notify many",
    description: "Stub.",
    inputSchema: {
      type: "object",
      properties: { items: { type: "array", items: { type: "object" } } },
      required: ["items"],
      additionalProperties: false,
    },
    annotations: MUTATING,
    exposedTo: ["ui", "assistant", "external"],
    handler: (args, env) => record("workspace.notify.batch", args, env),
  });
  registry.register({
    name: "workspace.notify.cancel",
    title: "Cancel",
    description: "Stub.",
    inputSchema: {
      type: "object",
      properties: { key: { type: "string" } },
      required: ["key"],
      additionalProperties: false,
    },
    annotations: DESTRUCTIVE,
    exposedTo: ["ui", "assistant", "external"],
    handler: (args, env) => record("workspace.notify.cancel", args, env),
  });
  registry.register({
    name: "workspace.people.list",
    title: "People",
    description: "Stub.",
    inputSchema: { type: "object", properties: { cardId: CARD_ID }, additionalProperties: false },
    annotations: READ_ONLY,
    exposedTo: ["ui", "assistant", "iframe"],
    handler: (args, env) => record("workspace.people.list", args, env),
  });
  const host = {
    store,
    registry,
    mountLayout: () => ({ unmount: () => undefined }),
    mountChildIcons: () => ({ unmount: () => undefined }),
  };
  const ctxOf = (id: string) => {
    const builder = contextBuilderFor(host, id, "full");
    const ctx = builder.build(store.getState());
    if (!ctx) throw new Error(`no context for ${id}`);
    return { ctx, builder };
  };
  return { store, registry, seen, ctxOf };
}

describe("caller card:<id>", () => {
  it("is its own kind and sees only the provision allow-list", () => {
    const { registry } = setup();
    expect(callerKind("card:a")).toBe("card");
    const names = registry.listTools("card:a").map((t) => t.name);
    expect(new Set(names)).toEqual(PROVISION_TOOLS);
  });

  it("an app frame sees its type's iframe tools and the allow-list, nothing else", () => {
    const { registry } = setup();
    const names = registry.listTools("iframe:a").map((t) => t.name);
    expect(names.filter((n) => !n.startsWith("card."))).toEqual([...PROVISION_TOOLS]);
    const notify = registry.listTools("ui").find((t) => t.name === "workspace.notify");
    if (!notify) throw new Error("no notify tool");
    expect(visibleTo(notify, "iframe:a")).toBe(true);
    expect(visibleTo(notify, "card:a")).toBe(true);
  });

  it("withOwnCard fills cardId only for a tool that takes one and a call that names none", () => {
    const { registry } = setup();
    const tool = (name: string) => registry.listTools("card:a").find((t) => t.name === name);
    expect(withOwnCard(tool("workspace.notify"), { text: "x" }, "a")).toEqual({
      text: "x",
      cardId: "a",
    });
    expect(withOwnCard(tool("workspace.notify"), { text: "x", cardId: "b" }, "a")).toEqual({
      text: "x",
      cardId: "b",
    });
    expect(withOwnCard(tool("workspace.notify.cancel"), { key: "k" }, "a")).toEqual({ key: "k" });
  });

  it("audit logs with card callers parse", () => {
    const parsed = parseAuditLog([
      { id: "e", at: "t", caller: "card:a", tool: "x", args: {}, before: [], after: [] },
    ]);
    expect(Array.isArray(parsed)).toBe(true);
  });
});

describe("ctx.call", () => {
  it("calls an allow-listed tool as card:<id>, cardId defaulting to the card", async () => {
    const { ctxOf, seen } = setup();
    const { ctx } = ctxOf("a");
    const result = await ctx.call("workspace.notify", { text: "Due" });
    expect(result).toEqual({ ok: true });
    expect(seen).toEqual([
      {
        tool: "workspace.notify",
        args: { text: "Due", cardId: "a" },
        caller: "card:a",
        scope: "a",
      },
    ]);
  });

  it("a read gets the card as its scope", async () => {
    const { ctxOf, seen } = setup();
    await ctxOf("a").ctx.call("workspace.people.list");
    expect(seen[0]).toMatchObject({ args: { cardId: "a" }, caller: "card:a", scope: "a" });
  });

  it("any other tool is refused notExposed", async () => {
    const { ctxOf, store } = setup();
    const result = await ctxOf("a").ctx.call("workspace.card.delete", { cardId: "a" });
    expect(isRefusal(result) && result.code).toBe("notExposed");
    expect(store.getState().tree.children.map((c) => c.id)).toContain("a");
  });

  it("another card, even a child, is outsideScope", async () => {
    const { ctxOf, seen } = setup();
    const { ctx } = ctxOf("a");
    const other = await ctx.call("workspace.notify", { text: "x", cardId: "b" });
    const child = await ctx.call("workspace.notify", { text: "x", cardId: "a1" });
    expect(isRefusal(other) && other.code).toBe("outsideScope");
    expect(isRefusal(child) && child.code).toBe("outsideScope");
    expect(seen).toEqual([]);
  });

  it("a destructive tool needs confirmation (declined without a dialog), as for an app frame", async () => {
    const { ctxOf, registry, seen } = setup();
    const declined = await ctxOf("a").ctx.call("workspace.notify.cancel", { key: "k1" });
    expect(isRefusal(declined) && declined.code).toBe("declined");
    registry.setConfirmHandler(() => Promise.resolve(true));
    expect(await ctxOf("a").ctx.call("workspace.notify.cancel", { key: "k1" })).toEqual({
      ok: true,
    });
    expect(seen.map((s) => s.tool)).toEqual(["workspace.notify.cancel"]);
  });

  it("after the mount ends, call is refused unmounted without a call", async () => {
    const { ctxOf, seen } = setup();
    const { ctx, builder } = ctxOf("a");
    builder.close();
    const result = await ctx.call("workspace.notify", { text: "x" });
    expect(isRefusal(result) && result.code).toBe("unmounted");
    expect(seen).toEqual([]);
  });
});

describe("confirmWhen", () => {
  it("adds confirmation for every caller but ui", async () => {
    const { registry, seen } = setup();
    const args = { text: "All hands", recipients: { workspace: true } };
    const assistant = await registry.callTool("workspace.notify", args, "assistant");
    const external = await registry.callTool("workspace.notify", args, "external");
    const ui = await registry.callTool("workspace.notify", args, "ui");
    expect(assistant.isError).toBe(true);
    expect(external.isError).toBe(true);
    expect(ui.isError).toBeFalsy();
    expect(seen.map((s) => s.caller)).toEqual(["ui"]);
    const one = await registry.callTool("workspace.notify", { text: "Just me" }, "assistant");
    expect(one.isError).toBeFalsy();
  });
});

describe("private data paths (spec 01-model §8, decision 165)", () => {
  const base = apply(build(["p", ROOT_ID, "project"]), {
    type: "setData",
    id: "p",
    data: { secret: "s3", n: 1 },
    stamp: STAMP,
  });

  it("keeps the paths out of the data summarize and locked see; the stored data keeps them", () => {
    expect(card(base, "p").data).toEqual({ secret: "s3", n: 1 });
    expect(selectSummary(base.tree, "p").facts).toEqual({ closed: false, sawSecret: false });
    const vaults = apply(
      build(),
      {
        type: "addChild",
        id: "v",
        parentId: ROOT_ID,
        cardType: VAULT_TYPE,
        data: { secret: "s3" },
        stamp: STAMP,
      },
      {
        type: "addChild",
        id: "w",
        parentId: ROOT_ID,
        cardType: VAULT_TYPE,
        data: { shut: true },
        stamp: STAMP,
      },
    );
    expect(card(vaults, "v").data).toEqual({ secret: "s3" });
    expect(selectSummary(vaults.tree, "v").facts).toEqual({ sawSecret: false });
    expect(selectLocked(vaults.tree, "v")).toBe(false);
    expect(selectLocked(vaults.tree, "w")).toBe(true);
  });

  it("strips JSON Pointers, nested and escaped, leaving other values and missing paths alone", () => {
    const data = { a: { "b/c": 1, d: [1, 2, 3] }, e: 2 };
    expect(stripPaths(data, [{ path: "/a/b~1c", level: "owner" }])).toEqual({
      a: { d: [1, 2, 3] },
      e: 2,
    });
    expect(stripPaths(data, [{ path: "/a/d/1", level: "editor" }])).toEqual({
      a: { "b/c": 1, d: [1, 3] },
      e: 2,
    });
    expect(stripPaths(data, [{ path: "/x/y", level: "owner" }])).toBe(data);
  });

  it("hides a path from a role below its level only, and none without roles", () => {
    const paths = [{ path: "/secret", level: "owner" as const }];
    expect(hiddenPaths(paths, "editor")).toEqual(paths);
    expect(hiddenPaths(paths, "owner")).toEqual([]);
    expect(hiddenPaths(paths, undefined)).toEqual([]);
  });

  it("refuses a lower grant's write of a private path (privatePath), not its other writes", () => {
    const shared = {
      ...apply(build(["p", ROOT_ID, "project"])),
      sync: { ...SAVED_STATUS, access: { roles: { [ROOT_ID]: "editor" as const } } },
    };
    const write = (data: Record<string, JsonValue>) =>
      writeProblem(shared, reducer(shared, { type: "setData", id: "p", data, stamp: STAMP }), []);
    const refused = write({ secret: "mine" });
    expect(isRefusal(refused) ? [refused.code, refused.params["path"]] : refused).toEqual([
      "privatePath",
      "/secret",
    ]);
    expect(write({ n: 2 })).toBe(true);
  });
});
