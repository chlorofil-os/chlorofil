/**
 * `ui.file.add` over workspaces (spec 07-commands §4, §5.3, decisions 105, 164): the card is made
 * in the workspace the call began in, also when another one is opened during the upload.
 */
import { describe, expect, it } from "vitest";
import { type AuditLog, createAuditLog } from "@/core/audit";
import type { BlobStore } from "@/core/blobs";
import { createCommandRegistry } from "@/core/commands";
import { ROOT_ID } from "@/core/model";
import { refusalOfResult } from "@/core/refusal";
import { registerCardType } from "@/core/registry";
import { createStore } from "@/core/store";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import type { BlobAccess } from "@/core/view";
import { createActiveProjection, createCallBinding, workspacesReducer } from "@/core/workspaces";
import { registerFileTools } from "@/shell-common/tools/fileTools";
import { build, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: "upload",
  label: "Upload",
  icon: { name: "file" },
  defaultData: () => ({}),
  isValid: (data): data is object => typeof data === "object" && data !== null,
  acceptsChildren: false,
  summarize: () => ({}),
  fromFile: (blob, name) => ({ blob: blob.id, name }),
  views: { thumbnail: VIEW, full: VIEW },
});

const AT = "2026-12-01T00:00:00.000Z";
const BLOB = { id: "11111111-1111-4111-8111-111111111111", mime: "text/plain", size: 1 };

/** Workspaces A (active) and B, `during` run while the file uploads. */
function setup(during: (open: (id: string) => void, unload: (id: string) => void) => void) {
  const entry = (id: string) => ({ id, tenantId: "local", title: id, createdAt: AT, openedAt: AT });
  const root = createStore(workspacesReducer, {
    me: { id: "local", name: "You" },
    tenants: [{ id: "local", name: "Local", role: "admin" }],
    activeTenant: "local",
    active: "A",
    spaces: {
      A: { status: "loaded", state: build(["a1", ROOT_ID]) },
      B: { status: "loaded", state: build(["b1", ROOT_ID]) },
    },
    directory: [entry("A"), entry("B")],
    device: {},
  });
  const audits = new Map<string, AuditLog>([
    ["A", createAuditLog()],
    ["B", createAuditLog()],
  ]);
  const registry = createCommandRegistry(createActiveProjection(root), {
    workspaces: createCallBinding(root, (id) => audits.get(id)),
  });
  const blobs = {
    available: () => true,
    upload: () => {
      during(
        (id) => {
          root.dispatch({ type: "activate", workspaceId: id, at: AT });
        },
        (id) => {
          root.dispatch({ type: "workspaceUnloaded", workspaceId: id });
        },
      );
      return Promise.resolve(BLOB);
    },
  } as unknown as BlobAccess & BlobStore;
  registerWorkspaceTools(registry, {
    audit: createAuditLog(),
    copyLink: () => Promise.resolve({ url: "", copied: false }),
    history: {
      back: () => undefined,
      forward: () => undefined,
      canGoBack: () => false,
      canGoForward: () => false,
    },
    blobs: () => blobs,
  });
  registerFileTools(registry, {
    pick: () => Promise.resolve(new File(["x"], "x.txt")),
    blobs: () => blobs,
  });
  const types = (id: string) => {
    const slot = root.getState().spaces[id];
    return slot?.status === "loaded" ? slot.state.tree.children.map((c) => c.type) : null;
  };
  const logged = (id: string) =>
    audits
      .get(id)
      ?.getEntries()
      .map((e) => e.tool);
  const add = () => registry.callTool("ui.file.add", { parentId: ROOT_ID, type: "upload" }, "ui");
  return { add, types, logged };
}

describe("ui.file.add binds to the workspace it began in (decision 105)", () => {
  it("creates the card there when another workspace is opened during the upload", async () => {
    const { add, types, logged } = setup((open) => {
      open("B");
    });
    const result = await add();
    expect(types("B")).toEqual(["container"]);
    expect(types("A")).toEqual(["container", "upload"]);
    expect(result.isError ?? false).toBe(false);
    expect(logged("A")).toHaveLength(1);
    expect(logged("B")).toEqual([]);
  });

  it("without a switch creates it with workspace.card.create", async () => {
    const { add, types, logged } = setup(() => undefined);
    await add();
    expect(types("A")).toEqual(["container", "upload"]);
    expect(logged("A")).toEqual(["workspace.card.create"]);
  });

  it("is notFound when its workspace was unloaded meanwhile", async () => {
    const { add, types } = setup((open, unload) => {
      open("B");
      unload("A");
    });
    expect(refusalOfResult(await add())?.code).toBe("notFound");
    expect(types("B")).toEqual(["container"]);
  });
});
