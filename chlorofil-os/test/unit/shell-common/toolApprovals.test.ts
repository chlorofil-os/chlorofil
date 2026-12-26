/**
 * Tool approval UI tools (`ui.toolApprovals.list`, `ui.toolApprovals.set`) and
 * `BootOptions.confirm` (spec 07-commands §4.1, §5.3, 09-architecture §5.1, decision 265).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCommandRegistry } from "@/core/commands";
import type { ConfirmAnswer, ConfirmRequest } from "@/core/commandTypes";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { createPanelState } from "@/core/panel";
import { createStore } from "@/core/store";
import { registerCardTools } from "@/core/tools/cardTools";
import { reducer } from "@/core/workspace";
import { createBoot, NO_HISTORY } from "@/shell-common/boot";
import { registerUiTools } from "@/shell-common/tools/ui";
import { build, card, memoryStorage, registerTestTypes } from "../core/fixtures";
import { createFixedWorkspaceDirectory } from "@/core/browser/workspaces";

registerTestTypes();

/** Registry with card tools and `ui.*` tools over `root > a`. */
function setup(answer: ConfirmAnswer = true) {
  const store = createStore(reducer, build(["a", ROOT_ID]));
  const registry = createCommandRegistry(store, {
    autoAllow: { allow: [{ caller: "iframe", tools: "*" }] },
  });
  registerCardTools(registry, {
    copyLink: () => Promise.resolve({ url: "", copied: false }),
  });
  const layout = DEFAULT_LAYOUT_OPTIONS;
  registerUiTools(registry, {
    layout,
    panel: createPanelState(store, layout, true),
    hasTitle: () => true,
    beginRename: () => true,
    openSwitcher: () => undefined,
    openCardMenu: () => true,
    openSettings: () => undefined,
    openPicker: () => undefined,
  });
  const asked: ConfirmRequest[] = [];
  registry.setConfirmHandler((req) => {
    asked.push(req);
    return Promise.resolve(answer);
  });
  return { store, registry, asked };
}

describe("ui.toolApprovals tools (decision 265)", () => {
  it("list returns all three sources, sorted, and set revokes session and always", async () => {
    const { registry, asked } = setup("session");
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "S1" }, "external");
    await registry.callTool(
      "ui.toolApprovals.set",
      {
        key: "assistant:workspace.card.move",
        scope: "always",
        allowed: true,
      },
      "ui",
    );
    await registry.callTool(
      "ui.toolApprovals.set",
      {
        key: "assistant:workspace.card.create",
        scope: "always",
        allowed: true,
      },
      "ui",
    );

    const listed = await registry.callTool("ui.toolApprovals.list", {}, "ui");
    expect(listed.structuredContent).toEqual({
      policy: ["iframe:*"],
      session: ["external:workspace.card.rename"],
      always: ["assistant:workspace.card.create", "assistant:workspace.card.move"],
    });

    await registry.callTool(
      "ui.toolApprovals.set",
      { key: "external:workspace.card.rename", scope: "session", allowed: false },
      "ui",
    );
    await registry.callTool(
      "ui.toolApprovals.set",
      { key: "assistant:workspace.card.move", scope: "always", allowed: false },
      "ui",
    );

    const after = await registry.callTool("ui.toolApprovals.list", {}, "ui");
    expect(after.structuredContent).toEqual({
      policy: ["iframe:*"],
      session: [],
      always: ["assistant:workspace.card.create"],
    });

    await registry.callTool("workspace.card.rename", { cardId: "a", title: "S2" }, "external");
    expect(asked).toHaveLength(2);
  });

  it("an always answer is saved through ui.toolApprovals.set to state.ui and the next call is not asked", async () => {
    const { store, registry, asked } = setup("always");
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "One" }, "external");
    expect(asked).toHaveLength(1);
    expect(store.getState().ui.toolApprovals).toEqual(["external:workspace.card.rename"]);
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "Two" }, "external");
    expect(asked).toHaveLength(1);
    expect(card(store.getState(), "a").title).toBe("Two");
  });
});

describe("BootOptions.confirm (decision 265)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("createBoot with confirm allows matching external calls without a confirm handler", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const page = { addEventListener: () => undefined, removeEventListener: () => undefined };
    vi.stubGlobal("document", { ...page, visibilityState: "visible" });
    vi.stubGlobal("window", page);
    const start = build(["a", ROOT_ID]);
    const boot = await createBoot(
      {
        directory: createFixedWorkspaceDirectory({
          workspace: {
            load: () => Promise.resolve(start),
            save: () => Promise.resolve(),
          },
          audit: { load: () => [], save: () => undefined, clear: () => undefined },
        }),
        confirm: { allow: [{ caller: "external", tools: ["workspace.card.rename"] }] },
      },
      NO_HISTORY,
    )();
    try {
      const result = await boot.registry.callTool(
        "workspace.card.rename",
        { cardId: "a", title: "Booted" },
        "external",
      );
      expect(result.isError).toBeFalsy();
      expect(card(boot.store.getState(), "a").title).toBe("Booted");
      expect(boot.audit.getEntries()[0]?.approval).toBe("policy");
    } finally {
      boot.dispose();
    }
  });
});
