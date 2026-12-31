/**
 * The controllers behind Manage workspaces (spec 05-shell §1.2, decision 108), History (spec
 * 07-commands §7.3) and a runtime field's row (spec 03-views §3.4).
 */
import { describe, expect, it, vi } from "vitest";
import { type CommandRegistry, createStore, type ToolResult, type WorkspacesHandle } from "@/core";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { reducer } from "@/core/workspace";
import { workspacesReducer } from "@/core/workspaces";
import type { ShellContext } from "@/shell-common/controller";
import type { FieldControl } from "@/shell-common/fields";
import { createFieldRowController } from "@/shell-common/fieldRowController";
import { createHistoryController } from "@/shell-common/historyController";
import { createManageWorkspacesController } from "@/shell-common/manageWorkspacesController";
import { shellConfigOf } from "@/shell-common/strings";
import { build, harness, registerTestTypes, STAMP } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

const AT = "2026-12-01T00:00:00.000Z";
const result = (structuredContent?: ToolResult["structuredContent"]): ToolResult => ({
  content: [{ type: "text", text: "" }],
  ...(structuredContent === undefined ? {} : { structuredContent }),
});
const REFUSED: ToolResult = { content: [{ type: "text", text: "no" }], isError: true };

/** A shell over root > a whose calls are recorded and answered by `answer`. */
function shellOf(answer: (name: string) => ToolResult | Promise<ToolResult> = () => result()) {
  const calls: unknown[] = [];
  const registry = {
    listTools: () => [],
    checkCall: () => true,
    onListChanged: () => () => undefined,
    callTool: (name: string, args: unknown) => {
      calls.push([name, args]);
      return Promise.resolve(answer(name));
    },
  } as unknown as CommandRegistry;
  const store = createStore(reducer, build(["a", ROOT_ID]));
  const shell: ShellContext = {
    store,
    registry,
    layout: DEFAULT_LAYOUT_OPTIONS,
    config: shellConfigOf(),
  };
  return { shell, calls };
}

describe("Manage workspaces (decision 108)", () => {
  const manageOf = (create = false, manages = true) => {
    const { shell, calls } = shellOf();
    const entry = (id: string) => ({ id, title: id, createdAt: AT, openedAt: AT });
    const root = createStore(workspacesReducer, {
      me: { id: "ada", name: "Ada" },
      tenants: [],
      activeTenant: "local",
      active: "A",
      spaces: { A: { status: "loaded", state: build(["a", ROOT_ID]) } },
      directory: [entry("A"), entry("B")],
      device: {},
    } as unknown as Parameters<typeof workspacesReducer>[0]);
    const close = vi.fn();
    const manage = createManageWorkspacesController(shell, {
      workspaces: { root, directory: { manages: () => manages } } as unknown as WorkspacesHandle,
      create,
      close,
    });
    manage.start();
    const row = (id: string) => {
      const found = manage.snapshot().rows.find((r) => r.id === id);
      if (!found) throw new Error(`no row ${id}`);
      return found;
    };
    return { manage, calls, close, row };
  };

  it("renames on commit, once, and only when the title changed", () => {
    const { manage, calls, close, row } = manageOf();
    manage.startRename(row("B"));
    manage.saveRename();
    expect(calls).toEqual([]);
    manage.startRename(row("B"));
    manage.setRename(" Beta ");
    manage.saveRename();
    manage.saveRename();
    expect(calls).toEqual([["workspace.directory.rename", { workspaceId: "B", title: "Beta" }]]);
    expect(manage.snapshot().editing).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });

  it("drops a cancelled rename, also when the blur follows", () => {
    const { manage, calls, row } = manageOf();
    manage.startRename(row("B"));
    manage.setRename("Beta");
    manage.cancelRename();
    manage.saveRename();
    expect(calls).toEqual([]);
  });

  it("creates and opens with a close, and opens the active one without a call", () => {
    const { manage, calls, close, row } = manageOf(true);
    expect(manage.snapshot().creating).toBe(true);
    manage.submitCreate({ title: "New" });
    expect(manage.snapshot()).toMatchObject({ creating: false, newTitle: "" });
    manage.open(row("A"));
    manage.open(row("B"));
    expect(calls).toEqual([
      ["workspace.directory.create", { title: "New" }],
      ["workspace.directory.open", { workspaceId: "B" }],
    ]);
    expect(close).toHaveBeenCalledTimes(3);
  });

  it("offers open only where the directory does not manage workspaces (decision 324)", () => {
    const { manage, calls, close, row } = manageOf(true, false);
    expect(manage.snapshot()).toMatchObject({ manages: false, creating: false });
    manage.startCreate();
    manage.startRename(row("B"));
    manage.askDelete(row("B"));
    manage.confirmDelete();
    expect(manage.snapshot()).toMatchObject({
      creating: false,
      editing: null,
      pendingDelete: null,
    });
    manage.open(row("B"));
    expect(calls).toEqual([["workspace.directory.open", { workspaceId: "B" }]]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("deletes only after the answer", () => {
    const { manage, calls, row } = manageOf();
    manage.askDelete(row("B"));
    manage.cancelDelete();
    manage.confirmDelete();
    expect(calls).toEqual([]);
    manage.askDelete(row("B"));
    manage.confirmDelete();
    expect(calls).toEqual([["workspace.directory.delete", { workspaceId: "B" }]]);
    expect(manage.snapshot().pendingDelete).toBeNull();
  });
});

describe("History (spec 07-commands §7.3)", () => {
  it("keeps the latest read, and reads again after a change until it stops", async () => {
    const answers: ((value: ToolResult) => void)[] = [];
    const { shell, calls } = shellOf(() => new Promise((resolve) => answers.push(resolve)));
    const history = createHistoryController(shell, "a");
    const stop = history.start();
    await flush();
    history.setSubtree(true);
    answers[1]?.(result({ entries: [] }));
    await flush();
    expect(history.snapshot()).toMatchObject({ subtree: true, empty: true, error: "" });
    answers[0]?.(REFUSED);
    await flush();
    expect(history.snapshot().error).toBe("");
    shell.store.dispatch({ type: "rename", id: "a", title: "Alpha", stamp: STAMP });
    expect(history.snapshot().title).toContain("Alpha");
    await flush();
    expect(calls).toHaveLength(3);
    stop();
    answers[2]?.(REFUSED);
    await flush();
    expect(history.snapshot().error).toBe("");
  });

  it("lists the change that made it read again", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID]));
    const history = createHistoryController({ store, registry, config: shellConfigOf() }, "a");
    history.start();
    await flush();
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "One" }, "ui");
    await flush();
    expect(history.snapshot().rows).toHaveLength(1);
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "Two" }, "ui");
    await flush();
    expect(history.snapshot().rows).toHaveLength(2);
  });

  it("drops an old error once a read succeeds", async () => {
    let answer = REFUSED;
    const { shell } = shellOf(() => answer);
    const history = createHistoryController(shell, "a");
    history.start();
    await flush();
    expect(history.snapshot().error).not.toBe("");
    answer = result({ entries: [] });
    history.setSubtree(true);
    await flush();
    expect(history.snapshot()).toMatchObject({ empty: true, error: "" });
  });

  it("keeps the rows shown when a later read is refused", async () => {
    const { store, registry } = harness(build(["a", ROOT_ID]));
    const history = createHistoryController({ store, registry, config: shellConfigOf() }, "a");
    history.start();
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "One" }, "ui");
    await flush();
    const { rows } = history.snapshot();
    expect(rows).toHaveLength(1);
    await registry.callTool("workspace.card.delete", { cardId: "a" }, "ui");
    await flush();
    expect(history.snapshot().error).not.toBe("");
    expect(history.snapshot().rows).toBe(rows);
  });

  it("shows why Restore was refused", async () => {
    const { shell } = shellOf(() => REFUSED);
    const history = createHistoryController(shell, "a");
    history.restore("e1");
    await flush();
    expect(history.snapshot().error).not.toBe("");
  });
});

describe("a runtime field's row (spec 03-views §3.4)", () => {
  const rowOf = (control: FieldControl["control"], answer = result()) => {
    const { shell, calls } = shellOf(() => answer);
    const field = {
      name: "n",
      label: "N",
      kind: control === "number" ? "number" : "string",
      required: false,
      schema: { type: control === "number" ? "number" : "string" },
    } as unknown as FieldControl["field"];
    const row = createFieldRowController(shell, "a", () => ({ field, control, value: "1" }));
    return { row, calls };
  };

  it("commits what was typed on leaving, and nothing when nothing was", async () => {
    const { row, calls } = rowOf("number");
    row.blur("1");
    expect(calls).toEqual([]);
    row.input("2");
    expect(row.snapshot().draft).toBe("2");
    row.blur("2");
    await flush();
    expect(calls).toEqual([
      ["workspace.card.setData", { cardId: "a", data: { fields: { n: 2 } } }],
    ]);
    expect(row.snapshot()).toEqual({ draft: null, message: "" });
  });

  it("commits a date at once", () => {
    const { row, calls } = rowOf("date");
    row.input("2026-12-01");
    expect(calls).toHaveLength(1);
  });

  it("keeps the draft with a message when the schema or the call refuses it", async () => {
    const { row, calls } = rowOf("number");
    row.commit("x");
    expect(calls).toEqual([]);
    expect(row.snapshot().draft).toBe("x");
    expect(row.snapshot().message).not.toBe("");
    const refused = rowOf("text", REFUSED);
    refused.row.commit("y");
    await flush();
    expect(refused.row.snapshot().draft).toBe("y");
    expect(refused.row.snapshot().message).not.toBe("");
  });
});
