/**
 * The read provision (spec 04-facts-query §3, decisions 112, 137–140): `readCard` and `queryCards`
 * in a reader's scope, `readScopeOf` by type, the memoised querier, the `ctx.read` / `ctx.query` /
 * `ctx.watch` members and the `workspace.card.query` tool with the assistant's scope and its CSV
 * and JSON export (decision 167). A `todo` type publishes `todo.open` as a fact; a `board` reads
 * its parent's subtree.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import { contextBuilderFor } from "@/core/context";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import {
  type CardQueryResult,
  cardQuerier,
  QUERY_LIMIT,
  queryCards,
  queryProblem,
  readCard,
  readScopeOf,
} from "@/core/query";
import { csvCell, csvValue, toCsv } from "@/core/csv";
import { isRefusal, type Refusal } from "@/core/refusal";
import { type CardTypeDef, registerCardType } from "@/core/registry";
import { createStore } from "@/core/store";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { reducer } from "@/core/workspace";
import { apply, build, registerTestTypes, STAMP, stampAt } from "./fixtures";

registerTestTypes();

interface Todo {
  readonly open: boolean;
}

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

const todoType: CardTypeDef<Todo> = {
  type: "todo",
  label: "Todo",
  icon: { name: "check" },
  defaultData: () => ({ open: true }),
  isValid: (data): data is Todo => isPlainObject(data) && typeof data["open"] === "boolean",
  acceptsChildren: false,
  summarize: ({ open }) => ({ text: open ? "Open" : "Done", facts: { "todo.open": open ? 1 : 0 } }),
  views: { thumbnail: VIEW, full: VIEW },
};

const boardType: CardTypeDef<Readonly<Record<string, unknown>>> = {
  type: "board",
  label: "Board",
  icon: { name: "list-filter" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: false,
  readScope: "parent",
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
};

registerCardType(todoType);
registerCardType(boardType);

/**
 * root ─ a (container) ─ a1 (todo, open), a2 (todo, done), a3 (note)
 *      ├ b (container) ─ b1 (todo, open)
 *      ├ board (board)
 *      └ bin (trash) ─ t1 (todo, open, trashed)
 */
function workspace() {
  return apply(
    build(
      ["a", ROOT_ID],
      ["a1", "a", "todo"],
      ["a2", "a", "todo"],
      ["a3", "a", "note"],
      ["b", ROOT_ID],
      ["b1", "b", "todo"],
      ["board", ROOT_ID, "board"],
      ["bin", ROOT_ID, "trash"],
      ["t1", ROOT_ID, "todo"],
    ),
    { type: "setData", id: "a2", data: { open: false }, stamp: STAMP },
    { type: "trash", id: "t1", stamp: stampAt("2026-10-01T00:00:00.000Z") },
  );
}

const ids = (result: CardQueryResult | Refusal) =>
  isRefusal(result) ? result.code : result.items.map((item) => item.meta.id);

describe("read scope", () => {
  it("is the card's own subtree by default and the parent's for readScope parent", () => {
    const { tree } = workspace();
    expect(readScopeOf(tree, "a")).toBe("a");
    expect(readScopeOf(tree, "board")).toBe(ROOT_ID);
    expect(readScopeOf(tree, "missing")).toBe("missing");
  });

  it("registerCardType refuses an unknown readScope", () => {
    expect(() =>
      registerCardType({ ...boardType, type: "bad-board", readScope: "all" as "parent" }),
    ).toThrow(/readScope/);
  });
});

describe("readCard", () => {
  it("gives meta, summary and location of a card in scope, never data", () => {
    const { tree } = workspace();
    const read = readCard(tree, "a", "a1");
    if (isRefusal(read)) throw new Error(read.reason);
    expect(read.meta.id).toBe("a1");
    expect(read.summary.facts).toEqual({ "todo.open": 1 });
    expect(read.location).toBe(`${tree.title} › ${tree.children[0]?.title ?? ""}`);
    expect(Object.keys(read).sort()).toEqual(["location", "meta", "summary"]);
  });

  it("refuses a card outside scope, a missing card and a card in trash", () => {
    const { tree } = workspace();
    expect(ids(readCard(tree, "a", "b1") as Refusal)).toBe("outsideScope");
    expect(ids(readCard(tree, "a", "nope") as Refusal)).toBe("notFound");
    expect(ids(readCard(tree, ROOT_ID, "t1") as Refusal)).toBe("alreadyInTrash");
  });

  it("keeps the same object while the card's meta, summary and location are unchanged", () => {
    const state = workspace();
    const first = readCard(state.tree, ROOT_ID, "a1");
    const next = apply(state, { type: "rename", id: "b1", title: "Elsewhere", stamp: STAMP });
    expect(readCard(next.tree, ROOT_ID, "a1")).toBe(first);
    const ticked = apply(state, { type: "setData", id: "a1", data: { open: false }, stamp: STAMP });
    expect(readCard(ticked.tree, ROOT_ID, "a1")).not.toBe(first);
  });
});

describe("queryCards", () => {
  it("matches by type in outline order, skipping the trash's items and the scope root", () => {
    const { tree } = workspace();
    expect(ids(queryCards(tree, ROOT_ID, { types: ["todo"] }))).toEqual(["a1", "a2", "b1"]);
    expect(ids(queryCards(tree, "a", {}))).toEqual(["a1", "a2", "a3"]);
  });

  it("filters by facts; a missing fact matches only ne and exists false", () => {
    const { tree } = workspace();
    const open = { fact: "todo.open", op: "gt", value: 0 } as const;
    expect(ids(queryCards(tree, ROOT_ID, { where: [open] }))).toEqual(["a1", "b1"]);
    const none = { fact: "todo.open", op: "eq", value: 0 } as const;
    expect(ids(queryCards(tree, "a", { where: [none] }))).toEqual(["a2"]);
    const not = { fact: "todo.open", op: "ne", value: 1 } as const;
    expect(ids(queryCards(tree, "a", { where: [not] }))).toEqual(["a2", "a3"]);
    const absent = { fact: "todo.open", op: "exists", value: false } as const;
    expect(ids(queryCards(tree, "a", { where: [absent] }))).toEqual(["a3"]);
  });

  it("narrows with under, refuses an under outside the scope, and leaves out the reader", () => {
    const { tree } = workspace();
    expect(ids(queryCards(tree, ROOT_ID, { under: "b" }))).toEqual(["b1"]);
    expect(ids(queryCards(tree, "a", { under: "b" }))).toBe("outsideScope");
    expect(ids(queryCards(tree, "a", { under: "nope" }))).toBe("notFound");
    expect(ids(queryCards(tree, "a", {}, "a2"))).toEqual(["a1", "a3"]);
  });

  it("keeps the given ids order, drops ids outside scope, cuts at limit with the total", () => {
    const { tree } = workspace();
    expect(ids(queryCards(tree, "a", { ids: ["a3", "b1", "a1", "nope"] }))).toEqual(["a3", "a1"]);
    const cut = queryCards(tree, ROOT_ID, { types: ["todo"], limit: 2 });
    if (isRefusal(cut)) throw new Error(cut.reason);
    expect(cut.items.map((i) => i.meta.id)).toEqual(["a1", "a2"]);
    expect(cut.total).toBe(3);
  });

  it("pages with offset: items from [offset, offset + limit), the total uncut (decision 269)", () => {
    const { tree } = workspace();
    const page = (offset: number, limit?: number) => {
      const result = queryCards(tree, ROOT_ID, {
        types: ["todo"],
        offset,
        ...(limit === undefined ? {} : { limit }),
      });
      if (isRefusal(result)) throw new Error(result.reason);
      return { items: result.items.map((i) => i.meta.id), total: result.total };
    };
    expect(page(0, 2)).toEqual({ items: ["a1", "a2"], total: 3 });
    expect(page(2, 2)).toEqual({ items: ["b1"], total: 3 });
    expect(page(1)).toEqual({ items: ["a2", "b1"], total: 3 });
    expect(page(5, 2)).toEqual({ items: [], total: 3 });
    const sorted = queryCards(tree, ROOT_ID, {
      types: ["todo"],
      sort: [{ meta: "id", dir: "desc" }],
      offset: 1,
      limit: 1,
      group: { fact: "todo.open" },
    });
    if (isRefusal(sorted)) throw new Error(sorted.reason);
    expect(sorted.items.map((i) => i.meta.id)).toEqual(["a2"]);
    expect(sorted.groups?.map((g) => g.items.map((i) => i.meta.id))).toEqual([["a2"]]);
  });

  it("refuses an offset that is not a non-negative integer", () => {
    expect(queryProblem({ offset: 0 })).toBe(true);
    expect(queryProblem({ offset: 600, limit: 500 })).toBe(true);
    for (const offset of [-1, 1.5, "2", null]) {
      const bad = queryProblem({ offset });
      expect(isRefusal(bad) && bad.code).toBe("invalidArguments");
    }
  });

  it("checks the query shape", () => {
    expect(queryProblem({ types: ["todo"], where: [{ fact: "x", op: "gt", value: 1 }] })).toBe(
      true,
    );
    const bad = queryProblem({ where: [{ fact: "x", op: "near", value: 1 }] });
    expect(isRefusal(bad) && bad.code).toBe("invalidArguments");
    expect(isRefusal(queryProblem({ kind: "todo" }))).toBe(true);
    const both = queryProblem({ where: [{ fact: "x", meta: "title", op: "eq", value: 1 }] });
    expect(isRefusal(both)).toBe(true);
    expect(isRefusal(queryProblem({ where: [{ fact: "x", op: "in", value: 1 }] }))).toBe(true);
    expect(isRefusal(queryProblem({ where: [{ fact: "x", op: "lt", value: true }] }))).toBe(true);
    expect(isRefusal(queryProblem({ where: [{ meta: "colour", op: "eq", value: 1 }] }))).toBe(true);
    expect(queryProblem({ sort: [{ meta: "updatedAt", dir: "desc" }], group: { fact: "x" } })).toBe(
      true,
    );
    expect(queryProblem({ where: [{ fact: "x", op: "lt", value: { fn: "now", args: {} } }] })).toBe(
      true,
    );
  });
});

interface Task {
  readonly status: string;
  readonly due?: string;
  readonly flag?: boolean;
  readonly owner?: { readonly ref: string };
  readonly size?: number;
}

const taskType: CardTypeDef<Task> = {
  type: "task",
  label: "Task",
  icon: { name: "check" },
  defaultData: () => ({ status: "open" }),
  isValid: (data): data is Task => isPlainObject(data) && typeof data["status"] === "string",
  acceptsChildren: false,
  summarize: ({ status, due, flag, owner, size }) => ({
    facts: {
      "task.status": status,
      ...(due === undefined ? {} : { "task.due": due }),
      ...(flag === undefined ? {} : { "task.flag": flag }),
      ...(owner === undefined ? {} : { "task.owner": owner }),
      ...(size === undefined ? {} : { "task.size": size }),
    },
  }),
  views: { thumbnail: VIEW, full: VIEW },
};

registerCardType(taskType);

/**
 * root ─ k1 (open, due 2026-10-05, flag, size 3), k2 (blocked, due 2026-10-01, owner k1),
 *        k3 (done, no due, size 1), k4 (open, due 2026-10-03, owner k1, details: { tag: "x" })
 */
function tasks() {
  const add = (id: string, data: Task, at: string) =>
    ({
      type: "addChild",
      id,
      parentId: ROOT_ID,
      cardType: "task",
      data,
      stamp: stampAt(at),
    }) as const;
  return apply(
    build(),
    add(
      "k1",
      { status: "open", due: "2026-10-05", flag: true, size: 3 },
      "2026-09-01T00:00:00.000Z",
    ),
    add(
      "k2",
      { status: "blocked", due: "2026-10-01", owner: { ref: "k1" } },
      "2026-09-02T00:00:00.000Z",
    ),
    add("k3", { status: "done", size: 1 }, "2026-09-03T00:00:00.000Z"),
    add(
      "k4",
      { status: "open", due: "2026-10-03", owner: { ref: "k1" } },
      "2026-09-04T00:00:00.000Z",
    ),
  );
}

describe("filters, sort and group (decision 149)", () => {
  it("in on a string fact, lt on an ISO date fact, exists, and eq on a reference", () => {
    const { tree } = tasks();
    const q = (where: unknown) => ids(queryCards(tree, ROOT_ID, { where } as never));
    expect(q([{ fact: "task.status", op: "in", value: ["open", "blocked"] }])).toEqual([
      "k1",
      "k2",
      "k4",
    ]);
    expect(q([{ fact: "task.due", op: "lt", value: "2026-10-04" }])).toEqual(["k2", "k4"]);
    expect(q([{ fact: "task.due", op: "exists" }])).toEqual(["k1", "k2", "k4"]);
    expect(q([{ fact: "task.owner", op: "eq", value: { ref: "k1" } }])).toEqual(["k2", "k4"]);
    expect(q([{ fact: "task.flag", op: "eq", value: true }])).toEqual(["k1"]);
    expect(q([{ fact: "task.size", op: "gte", value: "2" }])).toEqual([]);
    expect(q([{ meta: "type", op: "eq", value: "task" }])).toEqual(["k1", "k2", "k3", "k4"]);
  });

  it("sorts by a fact (missing last both ways) and by a meta field, ties in outline order", () => {
    const { tree } = tasks();
    const sorted = (sort: unknown) => ids(queryCards(tree, ROOT_ID, { sort } as never));
    expect(sorted([{ fact: "task.due" }])).toEqual(["k2", "k4", "k1", "k3"]);
    expect(sorted([{ fact: "task.due", dir: "desc" }])).toEqual(["k1", "k4", "k2", "k3"]);
    expect(sorted([{ meta: "createdAt", dir: "desc" }])).toEqual(["k4", "k3", "k2", "k1"]);
    expect(sorted([{ fact: "task.status" }])).toEqual(["k2", "k3", "k1", "k4"]);
  });

  it("groups by a fact: first appearance, a missing value as the null group, last", () => {
    const { tree } = tasks();
    const result = queryCards(tree, ROOT_ID, { group: { fact: "task.owner" } });
    if (isRefusal(result)) throw new Error(result.reason);
    expect(result.groups?.map((g) => [g.value, g.items.map((i) => i.meta.id)])).toEqual([
      [{ ref: "k1" }, ["k2", "k4"]],
      [null, ["k1", "k3"]],
    ]);
    const byStatus = queryCards(tree, ROOT_ID, {
      sort: [{ fact: "task.status" }],
      group: { fact: "task.status" },
    });
    if (isRefusal(byStatus)) throw new Error(byStatus.reason);
    expect(byStatus.groups?.map((g) => g.value)).toEqual(["blocked", "done", "open"]);
  });

  it("refersTo lists the cards whose data or facts reference a card", () => {
    const { tree } = tasks();
    expect(ids(queryCards(tree, ROOT_ID, { refersTo: "k1" }))).toEqual(["k2", "k4"]);
    expect(ids(queryCards(tree, ROOT_ID, { refersTo: "k3" }))).toEqual([]);
  });

  it("filters on meta stamps", () => {
    const { tree } = tasks();
    const after = { meta: "createdAt", op: "gte", value: "2026-09-03" } as const;
    expect(ids(queryCards(tree, ROOT_ID, { where: [after] }))).toEqual(["k3", "k4"]);
    const by = { meta: "updatedBy", op: "eq", value: "tester" } as const;
    expect(ids(queryCards(tree, ROOT_ID, { where: [by] }))).toEqual(["k1", "k2", "k3", "k4"]);
  });
});

describe("cardQuerier", () => {
  it("returns the same result object until a change shows in it", () => {
    const query = cardQuerier();
    const state = workspace();
    const q = { types: ["todo"] };
    const first = query(state.tree, ROOT_ID, q);
    expect(query(state.tree, ROOT_ID, { types: ["todo"] })).toBe(first);
    const unrelated = apply(state, { type: "rename", id: "a3", title: "Other note", stamp: STAMP });
    expect(query(unrelated.tree, ROOT_ID, q)).toBe(first);
    const ticked = apply(unrelated, {
      type: "setData",
      id: "b1",
      data: { open: false },
      stamp: STAMP,
    });
    const after = query(ticked.tree, ROOT_ID, q);
    expect(after).not.toBe(first);
    expect(ids(after)).toEqual(["a1", "a2", "b1"]);
  });

  it("refuses a malformed query with invalidArguments", () => {
    const result = cardQuerier()(workspace().tree, ROOT_ID, { types: "todo" });
    expect(ids(result)).toBe("invalidArguments");
  });
});

/**
 * A store over `state` (default `workspace()`) with the workspace tools, the assistant scoped to
 * card `a`.
 */
function setup(state = workspace()) {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, { audit, assistantScope: () => "a" });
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
  const host = {
    store,
    registry,
    mountLayout: () => ({ unmount: () => undefined }),
    mountChildIcons: () => ({ unmount: () => undefined }),
  };
  return { store, registry, host };
}

describe("ctx.read, ctx.query, ctx.watch", () => {
  it("read and query use the card's read scope", () => {
    const { store, host } = setup();
    const ctx = contextBuilderFor(host, "board", "thumbnail").build(store.getState());
    if (!ctx) throw new Error("no ctx");
    expect(ids(ctx.query({ types: ["todo"] }))).toEqual(["a1", "a2", "b1"]);
    expect(isRefusal(ctx.read("b1"))).toBe(false);
    const own = contextBuilderFor(host, "a", "full").build(store.getState());
    if (!own) throw new Error("no ctx");
    expect(ids(own.query({ types: ["todo"] }))).toEqual(["a1", "a2"]);
    expect(ids(own.read("b1") as Refusal)).toBe("outsideScope");
    expect(ids(ctx.query({ types: ["todo"], offset: 1, limit: 1 }))).toEqual(["a2"]);
  });

  it("watch calls back only when the result changes, and stops at unmount", () => {
    const { store, host, registry } = setup();
    const builder = contextBuilderFor(host, "board", "full");
    const ctx = builder.build(store.getState());
    if (!ctx) throw new Error("no ctx");
    const seen: (string[] | string)[] = [];
    ctx.watch({ types: ["todo"], where: [{ fact: "todo.open", op: "gt", value: 0 }] }, (r) =>
      seen.push(ids(r)),
    );
    registry.callToolSync("workspace.card.rename", { cardId: "a3", title: "Renamed" }, "ui");
    expect(seen).toEqual([]);
    registry.callToolSync("workspace.card.setData", { cardId: "a1", data: { open: false } }, "ui");
    expect(seen).toEqual([["b1"]]);
    builder.close();
    registry.callToolSync("workspace.card.setData", { cardId: "a1", data: { open: true } }, "ui");
    expect(seen).toEqual([["b1"]]);
    expect(ids(ctx.query({}) as Refusal)).toBe("unmounted");
  });
});

describe("workspace.card.query", () => {
  it("returns metas, summaries and locations, never data", () => {
    const { registry } = setup();
    const result = registry.callToolSync("workspace.card.query", { types: ["todo"] }, "ui");
    const content = result.structuredContent;
    if (!isPlainObject(content) || !Array.isArray(content["items"])) throw new Error("no items");
    expect(content["total"]).toBe(3);
    const first: unknown = content["items"][0];
    expect(isPlainObject(first) && Object.keys(first).sort()).toEqual([
      "location",
      "meta",
      "summary",
    ]);
  });

  it("takes offset: a later page, the total uncut; a negative offset is refused", () => {
    const { registry } = setup();
    const result = registry.callToolSync(
      "workspace.card.query",
      { types: ["todo"], offset: 1, limit: 1 },
      "ui",
    );
    const content = result.structuredContent;
    if (!isPlainObject(content) || !Array.isArray(content["items"])) throw new Error("no items");
    expect(content["total"]).toBe(3);
    const first: unknown = content["items"][0];
    expect(content["items"]).toHaveLength(1);
    expect(isPlainObject(first) && isPlainObject(first["meta"]) && first["meta"]["id"]).toBe("a2");
    const bad = registry.callToolSync("workspace.card.query", { offset: -1 }, "ui");
    expect(bad.isError).toBe(true);
  });

  it("keeps the assistant inside its scope", () => {
    const { registry } = setup();
    const mine = registry.callToolSync("workspace.card.query", { types: ["todo"] }, "assistant");
    const content = mine.structuredContent;
    expect(isPlainObject(content) && content["total"]).toBe(2);
    const outside = registry.callToolSync("workspace.card.query", { cardId: "b" }, "assistant");
    expect(outside.isError).toBe(true);
    const code = outside.structuredContent;
    expect(isPlainObject(code) && code["code"]).toBe("outsideScope");
  });
});

/** The file a query export returned: its name, MIME type and text. */
function exported(result: { readonly file?: { name: string; mime: string; text?: string } }) {
  const { file } = result;
  if (file?.text === undefined) throw new Error("no text file");
  return { name: file.name, mime: file.mime, text: file.text };
}

describe("CSV", () => {
  it("quotes only cells that need it and doubles quotes", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(" padded")).toBe('" padded"');
    expect(
      toCsv([
        ["a", "b"],
        ["1", "x,y"],
      ]),
    ).toBe('a,b\r\n1,"x,y"\r\n');
  });

  it("writes JSON values as text", () => {
    expect([undefined, null, "s", 3, true, [1], { a: 1 }].map(csvValue)).toEqual([
      "",
      "",
      "s",
      "3",
      "true",
      "[1]",
      '{"a":1}',
    ]);
  });
});

describe("workspace.card.query export (decision 167)", () => {
  it("format csv returns a file with a header and one row per result", () => {
    const { registry } = setup();
    const result = registry.callToolSync(
      "workspace.card.query",
      { types: ["todo"], format: "csv" },
      "ui",
    );
    const { name, mime, text } = exported(result);
    expect(mime).toBe("text/csv");
    expect(name).toMatch(/^chlorofil-workspace-\d{4}-\d{2}-\d{2}\.csv$/);
    const rows = text.trimEnd().split("\r\n");
    expect(rows[0]).toBe("id,number,type,title,location,todo.open");
    expect(rows).toHaveLength(4);
    expect(rows.slice(1).map((r) => r.split(",")[0])).toEqual(["a1", "a2", "b1"]);
    expect(rows[1]?.endsWith(",1")).toBe(true);
    expect(rows[2]?.endsWith(",0")).toBe(true);
  });

  it("columns pick and label the CSV columns", () => {
    const { registry } = setup();
    const result = registry.callToolSync(
      "workspace.card.query",
      {
        types: ["todo"],
        format: "csv",
        columns: [{ meta: "title", label: "Name" }, { fact: "todo.open" }, { location: true }],
      },
      "ui",
    );
    const rows = exported(result).text.trimEnd().split("\r\n");
    expect(rows[0]).toBe("Name,todo.open,location");
    expect(rows).toHaveLength(4);
  });

  it("refuses a column naming two fields", () => {
    const { registry } = setup();
    const result = registry.callToolSync(
      "workspace.card.query",
      { format: "csv", columns: [{ meta: "title", fact: "x" }] },
      "ui",
    );
    expect(result.isError).toBe(true);
    const content = result.structuredContent;
    expect(isPlainObject(content) && content["code"]).toBe("invalidArguments");
  });

  it("format json returns the result as a JSON file; structuredContent describes it", () => {
    const { registry } = setup();
    const result = registry.callToolSync(
      "workspace.card.query",
      { types: ["todo"], format: "json" },
      "ui",
    );
    const { name, mime, text } = exported(result);
    expect(mime).toBe("application/json");
    expect(name.endsWith(".json")).toBe(true);
    const body: unknown = JSON.parse(text);
    expect(isPlainObject(body) && body["total"]).toBe(3);
    const content = result.structuredContent;
    const file = isPlainObject(content) ? content["file"] : undefined;
    expect(isPlainObject(file) && file["name"]).toBe(name);
    expect(isPlainObject(file) && file["size"]).toBe(new TextEncoder().encode(text).length);
  });

  it("an export without limit returns up to the maximum, not the default page", () => {
    const count = QUERY_LIMIT + 5;
    const many = build(
      ...Array.from({ length: count }, (_, i) => [`m${String(i)}`, ROOT_ID, "todo"] as const),
    );
    const { registry } = setup(many);
    const page = registry.callToolSync("workspace.card.query", {}, "ui").structuredContent;
    if (!isPlainObject(page) || !Array.isArray(page["items"])) throw new Error("no items");
    expect(page["items"]).toHaveLength(QUERY_LIMIT);
    expect(page["total"]).toBe(count);
    const all = registry.callToolSync("workspace.card.query", { format: "json" }, "ui");
    const body: unknown = JSON.parse(exported(all).text);
    if (!isPlainObject(body) || !Array.isArray(body["items"])) throw new Error("no items");
    expect(body["items"]).toHaveLength(count);
    expect(body["total"]).toBe(count);
  });
});
