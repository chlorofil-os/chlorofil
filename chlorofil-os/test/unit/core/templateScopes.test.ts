/**
 * Scoped templates (spec 02-card-types §4, 07-commands §5.1, decision 303):
 * `workspace.template.setScope` stores a template's scope in the templates card's data (undoable,
 * idempotent, cleared with neither field); `workspace.template.use` refuses a destination outside
 * `under` or of a type outside `parentTypes` (`templateOutOfScope`); `workspace.template.list
 * { parentId }` keeps the templates offered there and names each scope.
 */
import { describe, expect, it } from "vitest";
import type { Caller } from "@/core/commandTypes";
import type { JsonValue } from "@/core/jsonSchema";
import { ROOT_ID, TEMPLATES_TYPE } from "@/core/model";
import { refusalOfResult } from "@/core/refusal";
import { registerCardType } from "@/core/registry";
import { isTemplateScope } from "@/core/tools/templateTools";
import { build, card, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType<Record<string, unknown>>({
  type: TEMPLATES_TYPE,
  label: "Templates",
  icon: { name: "layout-template" },
  defaultData: () => ({}),
  isValid: (data): data is Record<string, unknown> => typeof data === "object" && data !== null,
  acceptsChildren: "any",
  singleton: true,
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
});

/**
 * Root ▸ templates `t` ▸ templates `tpl`, `free`; root ▸ `a` ▸ `a1`; root ▸ `p` (a `project`) ▸
 * `p1`; root ▸ `b`.
 */
function setup() {
  const h = harness(
    build(
      ["t", ROOT_ID, TEMPLATES_TYPE],
      ["tpl", "t"],
      ["free", "t"],
      ["a", ROOT_ID],
      ["a1", "a"],
      ["p", ROOT_ID, "project"],
      ["p1", "p"],
      ["b", ROOT_ID],
    ),
  );
  const call = async (tool: string, args: JsonValue, caller: Caller = "ui") => {
    const result = await h.registry.callTool(tool, args, caller);
    return { result, code: refusalOfResult(result)?.code };
  };
  const use = (parentId: string, templateId = "tpl") =>
    call("workspace.template.use", { templateId, parentId });
  return { ...h, call, use };
}

describe("workspace.template.setScope (decision 303)", () => {
  it("stores the scope in the templates card's data and clears it with neither field", async () => {
    const { store, call, audit } = setup();
    expect(
      (await call("workspace.template.setScope", { templateId: "tpl", under: ["a"] })).code,
    ).toBeUndefined();
    expect(card(store.getState(), "t").data).toEqual({ scopes: { tpl: { under: ["a"] } } });
    const entries = audit.getEntries().length;
    await call("workspace.template.setScope", { templateId: "tpl", under: ["a"] });
    expect(audit.getEntries().length).toBe(entries);
    await call("workspace.template.setScope", { templateId: "tpl" });
    expect(card(store.getState(), "t").data).toEqual({});
  });

  it("is undoable", async () => {
    const { store, call } = setup();
    await call("workspace.template.setScope", { templateId: "tpl", parentTypes: ["project"] });
    expect((await call("workspace.undo", {})).code).toBeUndefined();
    expect(card(store.getState(), "t").data).toEqual({});
  });

  it("refuses a card that is not a template, and callers other than ui", async () => {
    const { call } = setup();
    expect(
      (await call("workspace.template.setScope", { templateId: "a", under: ["a"] })).code,
    ).toBe("notATemplate");
    expect(
      (await call("workspace.template.setScope", { templateId: "tpl" }, "assistant")).code,
    ).toBe("notExposed");
  });
});

describe("workspace.template.use in a scope (decision 303)", () => {
  it("offers an under-scoped template inside those cards only", async () => {
    const { call, use } = setup();
    await call("workspace.template.setScope", { templateId: "tpl", under: ["a"] });
    expect((await use("a")).code).toBeUndefined();
    expect((await use("a1")).code).toBeUndefined();
    expect((await use("b")).code).toBe("templateOutOfScope");
    expect((await use("b", "free")).code).toBeUndefined();
  });

  it("offers a type-scoped template into parents of those types only", async () => {
    const { call, use } = setup();
    await call("workspace.template.setScope", { templateId: "tpl", parentTypes: ["project"] });
    expect((await use("p")).code).toBeUndefined();
    expect((await use("p1")).code).toBe("templateOutOfScope");
  });

  it("needs both when both are set", async () => {
    const { call, use } = setup();
    await call("workspace.template.setScope", {
      templateId: "tpl",
      under: ["p"],
      parentTypes: ["container"],
    });
    expect((await use("p")).code).toBe("templateOutOfScope");
    expect((await use("p1")).code).toBeUndefined();
    expect((await use("a")).code).toBe("templateOutOfScope");
  });

  it("checkCall gives Plus the same answer", async () => {
    const { call, registry } = setup();
    await call("workspace.template.setScope", { templateId: "tpl", under: ["a"] });
    const check = (parentId: string) =>
      registry.checkCall("workspace.template.use", { templateId: "tpl", parentId }, "ui");
    expect(check("a1")).toBe(true);
    expect(check("b")).toMatchObject({ code: "templateOutOfScope", params: { cardId: "tpl" } });
  });
});

describe("workspace.template.list { parentId } (decision 303)", () => {
  it("keeps the templates offered there and names each scope", async () => {
    const { call } = setup();
    await call("workspace.template.setScope", { templateId: "tpl", under: ["a"] });
    const names = async (args: JsonValue) => {
      const { result } = await call("workspace.template.list", args);
      const listed = (result.structuredContent as { templates: { meta: { id: string } }[] })
        .templates;
      return listed.map((t) => t.meta.id);
    };
    expect(await names({})).toEqual(["tpl", "free"]);
    expect(await names({ parentId: "a1" })).toEqual(["tpl", "free"]);
    expect(await names({ parentId: "b" })).toEqual(["free"]);
    const { result } = await call("workspace.template.list", {});
    expect(result.structuredContent).toMatchObject({
      templates: [{ meta: { id: "tpl" }, scope: { under: ["a"] } }, { meta: { id: "free" } }],
    });
  });
});

describe("isTemplateScope", () => {
  it("needs a field, nonempty lists of names and nothing else", () => {
    expect(isTemplateScope({ under: ["a"] })).toBe(true);
    expect(isTemplateScope({})).toBe(false);
    expect(isTemplateScope({ under: [] })).toBe(false);
    expect(isTemplateScope({ parentTypes: ["x"], other: 1 })).toBe(false);
  });
});
