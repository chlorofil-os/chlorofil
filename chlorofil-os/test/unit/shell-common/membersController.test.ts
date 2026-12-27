/**
 * The Members tab's controller on a switch (spec 05-shell §1.3, decision 318): the list reloads,
 * and the members of the workspace left are gone at once, so none of them can be changed in the
 * one opened.
 */
import { describe, expect, it } from "vitest";
import { type CommandRegistry, createStore, type ToolResult } from "@/core";
import { ROOT_ID } from "@/core/model";
import { workspacesReducer } from "@/core/workspaces";
import { DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { createMembersController } from "@/shell-common/tenancy";
import { build, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

const AT = "2026-12-01T00:00:00.000Z";

describe("the Members tab on a workspace switch (decision 318)", () => {
  it("drops the previous workspace's rows before the new list arrives", async () => {
    const entry = (id: string) => ({ id, tenantId: "t1", title: id, createdAt: AT, openedAt: AT });
    const root = createStore(workspacesReducer, {
      me: { id: "ada", name: "Ada" },
      tenants: [{ id: "t1", name: "Acme", role: "admin" }],
      activeTenant: "t1",
      active: "A",
      spaces: {
        A: { status: "loaded", state: build(["a", ROOT_ID]) },
        B: { status: "loaded", state: build(["b", ROOT_ID]) },
      },
      directory: [entry("A"), entry("B")],
      device: {},
    });
    const answers: ((result: ToolResult) => void)[] = [];
    const registry = {
      callTool: () => new Promise<ToolResult>((resolve) => answers.push(resolve)),
    } as unknown as CommandRegistry;
    const controller = createMembersController(registry, root, S);
    const stop = controller.start();
    answers[0]?.({
      content: [{ type: "text", text: "" }],
      structuredContent: { members: [{ id: "bob", name: "Bob", role: "viewer" }] },
    });
    await flush();
    expect(controller.snapshot().rows.map((r) => r.id)).toEqual(["bob"]);
    root.dispatch({ type: "activate", workspaceId: "B", at: AT });
    expect(controller.snapshot().loading).toBe(true);
    expect(controller.snapshot().rows).toEqual([]);
    stop();
  });
});
