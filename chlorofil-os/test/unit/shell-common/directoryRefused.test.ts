/**
 * What the backend answers to a directory request it refuses (spec 07-commands §5.1): the tools name
 * it as `notMember`, `notAllowed` or `refused` with the problem, as the member tools do, not `failed`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JsonObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { refusalOfResult } from "@/core/refusal";
import { createBoot, NO_HISTORY } from "@/shell-common/boot";
import { build, memoryStorage, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const PROBLEM = "urn:chlorofil:problem";
const CAPS = {
  levels: ["L0", "L1"],
  auth: [{ type: "cookie" }],
  conflictPolicy: "client",
  limits: {},
};
const ME = {
  id: "u1",
  name: "Ada",
  tenants: [
    { id: "acme", name: "Acme", role: "member" },
    { id: "beta", name: "Beta", role: "member" },
  ],
};
const WORKSPACES = ["w1", "w2"].map((id) => ({ id, title: id, tenantId: "acme" }));

const refused = (status: number, kind: string) =>
  Response.json({ type: `${PROBLEM}:${kind}`, title: `No: ${kind}`, status }, { status });

beforeEach(() => {
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", { ...target, visibilityState: "visible", cookie: "" });
  vi.stubGlobal("window", target);
  vi.stubGlobal("localStorage", memoryStorage());
  const { tree, ui } = build(["card", ROOT_ID]);
  const answer = (method: string, { pathname, searchParams }: URL): Response => {
    if (pathname === "/capabilities") return Response.json(CAPS);
    if (pathname === "/me") return Response.json(ME);
    if (pathname.endsWith("/document")) {
      return Response.json({ tree, ui }, { headers: { ETag: '"1"' } });
    }
    if (method === "DELETE") return refused(403, "forbidden");
    if (pathname.endsWith("/cards/root")) return refused(423, "locked");
    if (method === "POST") return refused(403, "forbidden");
    if (searchParams.get("tenant") === "beta") return refused(403, "not-member");
    return Response.json({ items: WORKSPACES, next: null });
  };
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) =>
      Promise.resolve(answer(init?.method ?? "GET", new URL(input))),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a directory request the backend refuses", () => {
  it.each<[string, JsonObject, string, string]>([
    ["workspace.directory.list", { tenantId: "beta" }, "notMember", "not-member"],
    ["workspace.tenant.open", { tenantId: "beta" }, "notMember", "not-member"],
    ["workspace.directory.create", { title: "New" }, "notAllowed", "forbidden"],
    ["workspace.directory.delete", { workspaceId: "w2" }, "notAllowed", "forbidden"],
    ["workspace.directory.rename", { workspaceId: "w2", title: "New" }, "refused", "locked"],
  ])("%s %j is %s", async (tool, args, code, kind) => {
    const boot = await createBoot(
      { backend: { baseUrl: "https://b.test", workspaceId: "w1", credentials: "include" } },
      NO_HISTORY,
    )();
    const result = await boot.registry.callTool(tool, args, "ui");
    expect(refusalOfResult(result)).toMatchObject({
      code,
      reason: `No: ${kind}`,
      params: { problem: `${PROBLEM}:${kind}` },
    });
    boot.dispose();
  });
});
