/**
 * `workspace.template.use` and scope (spec 07-commands §4, §5): a scoped caller copies a template
 * that lies outside its scope, since the template is read-only input, while the destination must be
 * in scope and `workspace.card.copy` still refuses the same source; `workspace.template.list` names
 * them to every caller (plan decision 121).
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import type { Caller } from "@/core/commandTypes";
import { createCommandRegistry } from "@/core/commands";
import type { JsonValue } from "@/core/jsonSchema";
import { ROOT_ID, TEMPLATES_TYPE } from "@/core/model";
import { refusalOfResult } from "@/core/refusal";
import { registerCardType } from "@/core/registry";
import { createStore } from "@/core/store";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { reducer } from "@/core/workspace";
import { build, card, childIds, registerTestTypes } from "./fixtures";

registerTestTypes();

/** A view that renders nothing: no view mounts in these tests. */
const VIEW = {
  mount: () => ({ update: () => undefined, unmount: () => undefined }),
};

registerCardType<Record<string, never>>({
  type: TEMPLATES_TYPE,
  label: "Templates",
  icon: { name: "layout-template" },
  defaultData: () => ({}),
  isValid: (data): data is Record<string, never> => typeof data === "object" && data !== null,
  acceptsChildren: "any",
  singleton: true,
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
});

/**
 * Root ▸ templates `t` ▸ template `tpl` ▸ `tc` (left out when `withTemplates` is false); root ▸
 * `a` (the assistant's scope) ▸ `inner`; root ▸ `b` (outside it). Ids of new cards are `id-<n>`.
 */
function setup(withTemplates = true) {
  const store = createStore(
    reducer,
    build(
      ...(withTemplates
        ? ([
            ["t", ROOT_ID, TEMPLATES_TYPE],
            ["tpl", "t"],
            ["tc", "tpl", "note"],
          ] as const)
        : []),
      ["a", ROOT_ID],
      ["inner", "a"],
      ["b", ROOT_ID],
    ),
  );
  const audit = createAuditLog();
  let ids = 0;
  const registry = createCommandRegistry(store, {
    audit,
    assistantScope: () => "a",
    newId: () => `id-${String((ids += 1))}`,
  });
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
  const call = async (tool: string, args: JsonValue, caller: Caller = "assistant") => {
    const result = await registry.callTool(tool, args, caller);
    return { result, code: refusalOfResult(result)?.code };
  };
  return { store, audit, registry, call };
}

describe("workspace.template.use scope (spec 07-commands §4, §5)", () => {
  it("copies a template outside the assistant's scope into its scope, as one audit entry", async () => {
    const { store, audit, call } = setup();
    const { result, code } = await call("workspace.template.use", {
      templateId: "tpl",
      parentId: "inner",
    });
    expect(code).toBeUndefined();
    expect(result.isError).toBeFalsy();
    const state = store.getState();
    const [copy] = childIds(state, "inner");
    expect(copy).toBeDefined();
    expect(card(state, copy ?? "").children.map((c) => c.type)).toEqual(["note"]);
    expect(childIds(state, "tpl")).toEqual(["tc"]);
    const entries = audit.getEntries();
    expect(entries.map((e) => [e.tool, e.caller])).toEqual([
      ["workspace.template.use", "assistant"],
    ]);
  });

  it("refuses a destination outside the scope", async () => {
    const { call } = setup();
    const { code } = await call("workspace.template.use", { templateId: "tpl", parentId: "b" });
    expect(code).toBe("outsideScope");
  });

  it("keeps workspace.card.copy's scope check on the source", async () => {
    const { call } = setup();
    const { code } = await call("workspace.card.copy", { cardId: "tpl", newParentId: "a" });
    expect(code).toBe("outsideScope");
  });

  it("refuses a card that is not a direct child of the templates card", async () => {
    const { call } = setup();
    const deeper = await call("workspace.template.use", { templateId: "tc", parentId: "a" });
    expect(deeper.code).toBe("notATemplate");
    const inScope = await call("workspace.template.use", { templateId: "inner", parentId: "a" });
    expect(inScope.code).toBe("notATemplate");
  });

  it("is checked the same way by checkCall", () => {
    const { registry } = setup();
    const args = { templateId: "tpl", parentId: "a" };
    expect(registry.checkCall("workspace.template.use", args, "assistant")).toBe(true);
    expect(registry.checkCall("workspace.template.use", args, "ui")).toBe(true);
  });
});

describe("workspace.template.list (spec 07-commands §5, decision 121)", () => {
  /** The listed templates' ids and, at depth 2, their children's ids. */
  const listed = (result: { structuredContent?: JsonValue }) => {
    const content = result.structuredContent as {
      templates: {
        meta: { id: string };
        describe: string;
        children?: { meta: { id: string } }[];
      }[];
    };
    return content.templates.map((t) => ({
      id: t.meta.id,
      children: t.children?.map((c) => c.meta.id),
    }));
  };

  it("lists the templates to the assistant, whose scope does not hold them", async () => {
    const { call } = setup();
    const outside = await call("workspace.card.list", { parentId: "t" });
    expect(outside.code).toBe("outsideScope");
    const shallow = await call("workspace.template.list", {});
    expect(shallow.code).toBeUndefined();
    expect(listed(shallow.result)).toEqual([{ id: "tpl", children: undefined }]);
    const deep = await call("workspace.template.list", { depth: 2 });
    expect(listed(deep.result)).toEqual([{ id: "tpl", children: ["tc"] }]);
  });

  it("writes no audit entry", async () => {
    const { audit, call } = setup();
    await call("workspace.template.list", {}, "ui");
    expect(audit.getEntries()).toEqual([]);
  });

  it("is empty without a templates card", async () => {
    const { call } = setup(false);
    const { result, code } = await call("workspace.template.list", {}, "external");
    expect(code).toBeUndefined();
    expect(listed(result)).toEqual([]);
  });
});
