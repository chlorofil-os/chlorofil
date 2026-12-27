/**
 * The palette's workspace and tenant commands (spec 05-shell §7, 07-commands §5.1): "Switch to
 * tenant ▸ {name}" for each other tenant, with more than one.
 */
import { describe, expect, it } from "vitest";
import type { TenantEntry, WorkspacesState } from "@/core";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { createSwitcherController } from "@/shell-common/switcherController";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const ACME: TenantEntry = { id: "acme", name: "Acme", role: "admin" };
const GLOBEX: TenantEntry = { id: "globex", name: "Globex", role: "admin" };

/** The commands a mount with `tenants` (the first active) lists for `query`. */
function commandsFor(tenants: readonly TenantEntry[], query: string) {
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const shell: ShellContext = {
    store,
    registry,
    layout: DEFAULT_LAYOUT_OPTIONS,
    config: shellConfigOf(),
  };
  const state = { directory: [], active: "", tenants, activeTenant: "acme" };
  const switcher = createSwitcherController(shell, {
    page: { frame: () => undefined, focusStage: () => undefined, focusLost: () => false },
    workspaces: {
      getState: () => state as unknown as WorkspacesState,
      subscribe: () => () => undefined,
    },
  });
  switcher.open(query);
  return switcher
    .snapshot()
    .options.flatMap((option) =>
      option.kind === "command" && option.command.tool === "workspace.tenant.open"
        ? [[option.command.title, option.command.args]]
        : [],
    );
}

describe("tenant commands (spec 07-commands §5.1)", () => {
  it("offers a switch to each tenant but the active one", () => {
    const globex = [["Switch to tenant ▸ Globex", { tenantId: "globex" }]];
    expect(commandsFor([ACME, GLOBEX], "tenant")).toEqual(globex);
    expect(commandsFor([ACME, GLOBEX], "> globex")).toEqual(globex);
  });

  it("offers none with one tenant", () => {
    expect(commandsFor([ACME], "tenant")).toEqual([]);
  });
});
