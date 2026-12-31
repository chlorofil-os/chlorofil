/**
 * The export and import tools against the mount option `transfer` (decision 325) and a directory
 * that does not manage workspaces (decision 324): a half turned off refuses every caller, and an
 * import as a new workspace is refused as the new workspace would be, while one into the current
 * workspace still runs. The import's confirmation asks where the file goes only then.
 */
import { describe, expect, it } from "vitest";
import type { CommandRegistry } from "@/core/commandTypes";
import { exportFile } from "@/core/exportImport";
import type { JsonValue } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { refuse } from "@/core/refusal";
import { MUTATING } from "@/core/tools/common";
import { checkImport } from "@/shell-common/dialogs";
import { DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { registerTransferTools } from "@/shell-common/tools/transfer";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const NOT_MANAGED = refuse("refused", "This app does not let you add, rename or delete workspaces");
const state = build(["a", ROOT_ID]);

/** The tools on a harness; `creates`: what `workspace.directory.create` answers. */
function setup(
  options: {
    readonly transfer?: { readonly import: boolean; readonly export: boolean };
    readonly creates?: boolean;
  } = {},
): CommandRegistry {
  const { registry } = harness(state);
  registry.register({
    name: "workspace.directory.create",
    title: "New workspace",
    description: "A stand-in for the directory's create.",
    inputSchema: {
      type: "object",
      properties: { rootType: { type: "string" }, open: { type: "boolean" } },
      additionalProperties: false,
    },
    annotations: MUTATING,
    exposedTo: ["ui", "assistant"],
    canCall: () => (options.creates === false ? NOT_MANAGED : true),
    handler: () => null,
  });
  registerTransferTools(registry, {
    openImport: () => true,
    flush: () => undefined,
    replaced: () => undefined,
    importAsNew: () => Promise.resolve(),
    rootTypes: [state.tree.type],
    ...(options.transfer ? { transfer: options.transfer } : {}),
  });
  return registry;
}

const file = JSON.parse(
  JSON.stringify(exportFile(state.tree, new Date("2026-12-01T00:00:00.000Z"))),
) as JsonValue;

const reasonOf = (registry: CommandRegistry, name: string, args: JsonValue, caller = "ui") => {
  const checked = registry.checkCall(name, args, caller as "ui" | "assistant");
  return checked === true ? true : checked.reason;
};

describe("transfer: { import, export } (decision 325)", () => {
  it("refuses an import to every caller with import: false, and leaves export on", () => {
    const registry = setup({ transfer: { import: false, export: true } });
    for (const caller of ["ui", "assistant"]) {
      expect(reasonOf(registry, "workspace.import", { file }, caller)).toBe(
        "This app does not offer import",
      );
      expect(reasonOf(registry, "workspace.export", {}, caller)).toBe(true);
      expect(reasonOf(registry, "workspace.export.markdown", {}, caller)).toBe(true);
    }
    expect(reasonOf(registry, "workspace.import", {})).toBe("This app does not offer import");
  });

  it("refuses both exports with export: false, and leaves import on", () => {
    const registry = setup({ transfer: { import: true, export: false } });
    for (const caller of ["ui", "assistant"]) {
      expect(reasonOf(registry, "workspace.export", {}, caller)).toBe(
        "This app does not offer export",
      );
      expect(reasonOf(registry, "workspace.export.markdown", {}, caller)).toBe(
        "This app does not offer export",
      );
      expect(reasonOf(registry, "workspace.import", { file }, caller)).toBe(true);
    }
  });

  it("offers everything by default", () => {
    const registry = setup();
    expect(reasonOf(registry, "workspace.export", {})).toBe(true);
    expect(reasonOf(registry, "workspace.import", { file })).toBe(true);
  });
});

describe("an import as a new workspace (decision 324)", () => {
  it("is refused as the new workspace is, while one into the current workspace runs", () => {
    const registry = setup({ creates: false });
    expect(reasonOf(registry, "workspace.import", { file })).toBe(NOT_MANAGED.reason);
    expect(reasonOf(registry, "workspace.import", { file, into: "new" }, "assistant")).toBe(
      NOT_MANAGED.reason,
    );
    expect(reasonOf(registry, "workspace.import", { file, into: "current" })).toBe(true);
  });

  it("asks where the file goes only while it may go into a new workspace", () => {
    const text = JSON.stringify(file);
    const ask = (creates: boolean) => {
      const checked = checkImport(setup({ creates }), S, state.tree, text, [], true);
      return "pending" in checked ? (checked.pending.asNew ?? false) : checked.error;
    };
    expect(ask(true)).toBe(true);
    expect(ask(false)).toBe(false);
    const single = checkImport(setup({ creates: true }), S, state.tree, text);
    expect("pending" in single && (single.pending.asNew ?? false)).toBe(false);
  });
});
