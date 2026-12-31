/**
 * The shell tools' controller (spec 07-commands §5, 06-persistence-sync §3, §9.3, plan decisions
 * 222, 229): the tools registered while started, what the mount offers read on every start, the
 * hooks they reach, and the import flow from the file picker to the import.
 */
import { describe, expect, it, vi } from "vitest";
import type { BlobAccess, JsonValue } from "@/core";
import type { ShareApi } from "@/core/browser/shareClient";
import { exportFile } from "@/core/exportImport";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { createPanelState } from "@/core/panel";
import type { ShellContext } from "@/shell-common/controller";
import {
  createShellToolsController,
  type ShellToolOffers,
} from "@/shell-common/shellToolsController";
import { shellConfigOf } from "@/shell-common/strings";
import { build, harness, registerTestTypes, registerDockType } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();
registerDockType();

/** A shell tools controller over root > a with recording hooks; `offers` is read on each start. */
function toolsOf(
  offers: ShellToolOffers = {},
  pickImport = () => Promise.resolve<string | null>(null),
) {
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const layout = DEFAULT_LAYOUT_OPTIONS;
  const shell: ShellContext = { store, registry, layout, config: shellConfigOf() };
  const dialogs = {
    settings: vi.fn(),
    picker: vi.fn(),
    confirmImport: vi.fn(),
    importFailed: vi.fn(),
    share: vi.fn(),
  };
  const hooks = {
    hasTitle: vi.fn(() => true),
    startRename: vi.fn(() => true),
    open: vi.fn(),
    show: vi.fn(() => true),
  };
  let current = offers;
  const tools = createShellToolsController(shell, {
    panel: createPanelState(store, layout, true),
    titles: { hasTitle: hooks.hasTitle, startRename: hooks.startRename },
    switcher: { open: hooks.open },
    cardMenu: { show: hooks.show },
    dialogs: {
      showSettings: dialogs.settings,
      showPicker: dialogs.picker,
      showImport: dialogs.confirmImport,
      showImportError: dialogs.importFailed,
      showShare: dialogs.share,
    },
    files: { pickImport, download: vi.fn(), pick: () => Promise.resolve(null) },
    persistence: { flush: vi.fn(), replaced: vi.fn() },
    offers: () => current,
  });
  const names = () => new Set(registry.listTools("ui").map((tool) => tool.name));
  return {
    store,
    registry,
    tools,
    dialogs,
    hooks,
    names,
    offer: (next: ShellToolOffers) => {
      current = next;
    },
  };
}

/** A share API that is available, with nothing behind it. */
const SHARE: ShareApi = {
  available: () => true,
  permissions: () => Promise.reject(new Error("unused")),
  grants: () => Promise.resolve([]),
  grant: () => Promise.reject(new Error("unused")),
  revokeGrant: () => Promise.resolve(),
  links: () => Promise.resolve([]),
  createLink: () => Promise.reject(new Error("unused")),
  revokeLink: () => Promise.resolve(),
  redeem: () => Promise.reject(new Error("unused")),
};

describe("shell tools controller", () => {
  it("registers nothing until started, and the ui and transfer tools while started", () => {
    const { tools, names } = toolsOf();
    expect(tools.snapshot().ready).toBe(false);
    expect(names().has("ui.cardMenu.open")).toBe(false);
    const stop = tools.start();
    expect(tools.snapshot().ready).toBe(true);
    expect(names().has("ui.cardMenu.open")).toBe(true);
    expect(names().has("ui.switcher.open")).toBe(true);
    expect(names().has("ui.card.dock")).toBe(true);
    expect(names().has("workspace.import")).toBe(true);
    expect(names().has("ui.share.open")).toBe(false);
    expect(names().has("ui.file.add")).toBe(false);
    stop();
    expect(tools.snapshot().ready).toBe(false);
    expect(names().has("ui.cardMenu.open")).toBe(false);
    expect(names().has("workspace.import")).toBe(false);
  });

  it("reads the offers on every start: share and file tools come and go with them", () => {
    const { tools, names, offer } = toolsOf();
    let stop = tools.start();
    expect(names().has("ui.share.open")).toBe(false);
    stop();
    offer({
      share: { api: SHARE, link: (token) => `#/s/${token}` },
      blobs: {} as BlobAccess,
    });
    stop = tools.start();
    expect(names().has("ui.share.open")).toBe(true);
    expect(names().has("ui.file.add")).toBe(true);
    stop();
    offer({ share: { api: { ...SHARE, available: () => false }, link: (token) => token } });
    tools.start();
    expect(names().has("ui.share.open")).toBe(false);
  });

  it("hands the ui tools to the other controllers", async () => {
    const { tools, registry, hooks } = toolsOf();
    tools.start();
    await registry.callTool("ui.switcher.open", { query: "ab" }, "ui");
    await registry.callTool("ui.cardMenu.open", { cardId: "a" }, "ui");
    await registry.callTool("ui.card.beginRename", { cardId: "a" }, "ui");
    await flush();
    expect(hooks.open).toHaveBeenCalledWith("ab");
    expect(hooks.show).toHaveBeenCalledWith("a");
    expect(hooks.startRename).toHaveBeenCalledWith("a");
  });

  it("the import picks a file, checks it and asks for confirmation", async () => {
    const other = build(["x", ROOT_ID], ["y", ROOT_ID], ["z", "y"]);
    const exported = exportFile(other.tree, new Date("2026-10-01T00:00:00.000Z"));
    const text = JSON.stringify(exported);
    const file: unknown = JSON.parse(text);
    const good = toolsOf({}, () => Promise.resolve(text));
    good.tools.start();
    await good.registry.callTool("workspace.import", {}, "ui");
    await flush();
    expect(good.dialogs.confirmImport).toHaveBeenCalledTimes(1);
    expect(good.dialogs.confirmImport).toHaveBeenCalledWith({
      file,
      n: 1,
      m: 3,
    });
    expect(good.dialogs.importFailed).not.toHaveBeenCalled();
    const bad = toolsOf({}, () => Promise.resolve(JSON.stringify({ format: "nope" })));
    bad.tools.start();
    await bad.registry.callTool("workspace.import", {}, "ui");
    await flush();
    expect(bad.dialogs.importFailed).toHaveBeenCalled();
    expect(bad.dialogs.confirmImport).not.toHaveBeenCalled();
    const cancelled = toolsOf();
    cancelled.tools.start();
    await cancelled.registry.callTool("workspace.import", {}, "ui");
    await flush();
    expect(cancelled.dialogs.importFailed).not.toHaveBeenCalled();
    expect(cancelled.dialogs.confirmImport).not.toHaveBeenCalled();
  });

  it("an import as new takes any of the mount's root types, one into the current its own", async () => {
    const at = new Date("2026-10-01T00:00:00.000Z");
    const { tree } = build(["x", ROOT_ID]);
    const note = { ...tree, type: "note", data: { text: "" }, children: [] };
    const text = JSON.stringify(exportFile(note, at));
    const file = JSON.parse(text) as JsonValue;
    const importAsNew = vi.fn(() => Promise.resolve());
    const offers = { importAsNew, rootTypes: ["container", "note"] };
    const { tools, registry, dialogs } = toolsOf(offers, () => Promise.resolve(text));
    tools.start();
    await registry.callTool("workspace.import", {}, "ui");
    await flush();
    expect(dialogs.importFailed).not.toHaveBeenCalled();
    expect(dialogs.confirmImport).toHaveBeenCalledWith({ file, n: 1, m: 0, asNew: true });
    tools.runImport(file, "new");
    await flush();
    expect(importAsNew).toHaveBeenCalledTimes(1);
    expect(registry.checkCall("workspace.import", { file, into: "current" }, "ui")).toMatchObject({
      code: "invalidImport",
    });
    const only = toolsOf({ importAsNew, rootTypes: ["container"] });
    only.tools.start();
    expect(only.registry.checkCall("workspace.import", { file }, "ui")).toMatchObject({
      code: "invalidImport",
    });
  });

  it("a refused import opens the failure notice", async () => {
    const { tools, dialogs } = toolsOf();
    tools.start();
    tools.runImport({ not: "a workspace" });
    await flush();
    expect(dialogs.importFailed).toHaveBeenCalled();
  });
});
