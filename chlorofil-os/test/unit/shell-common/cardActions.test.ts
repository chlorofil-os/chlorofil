/**
 * The card actions' controller (spec 05-shell §4.1 – §4.6, plan decisions 222, 229): the calls a
 * card's controls make, Delete with its confirmation and focus after, Plus's reveal of the card it
 * added, the title targets of `ui.card.beginRename`, the card menu's entry points, and whether
 * Share opens the Share dialog.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type CardId,
  type FullContext,
  type JsonValue,
  type RecommendedAction,
  registerCardType,
} from "@/core";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { contextBuilderFor } from "@/core/context";
import { createPanelState } from "@/core/panel";
import { refuse } from "@/core/refusal";
import { errorResult, ToolError } from "@/core/toolResults";
import {
  type CardActionsPage,
  createCardActionsController,
} from "@/shell-common/cardActionsController";
import { containerActions } from "@/shell-common/containerActions";
import { createDragController } from "@/shell-common/dragController";
import type { ShellContext } from "@/shell-common/controller";
import { createCardMenuController } from "@/shell-common/menuController";
import { runRecommended } from "@/shell-common/recommended";
import { shellConfigOf } from "@/shell-common/strings";
import { registerShareTools } from "@/shell-common/tools/shareTools";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

/**
 * Card actions over root > a > (a1, a2), b with a page that runs a frame at once, records its
 * focus moves and shows a tile for every card in `tiles`.
 */
function actionsOf(tiles: CardId[] = []) {
  const { store, registry } = harness(
    build(["a", ROOT_ID], ["a1", "a"], ["a2", "a"], ["b", ROOT_ID]),
  );
  const layout = DEFAULT_LAYOUT_OPTIONS;
  const shell: ShellContext = { store, registry, layout, config: shellConfigOf() };
  const focus: string[] = [];
  let lost = true;
  const page: CardActionsPage = {
    frame: (run) => run(),
    focusLost: () => lost,
    focusHeading: () => focus.push("heading"),
    focusNeighbour: (id) => tiles.includes(id) && focus.push(`tile ${id}`) > 0,
    focusAdded: (id) => tiles.includes(id) && focus.push(`tile ${id}`) > 0,
    focusAddedIcon: (id) => tiles.includes(`icon ${id}`) && focus.push(`icon ${id}`) > 0,
  };
  const dialogs = {
    confirmDelete: vi.fn(),
    emptyTrash: vi.fn(),
    shareFallback: vi.fn(),
    history: vi.fn(),
  };
  const stage = { open: vi.fn(), zoomOut: vi.fn(), navigate: vi.fn() };
  const announce = vi.fn();
  const cardMenu = createCardMenuController<string>(shell, { anchor: () => undefined });
  const actions = createCardActionsController<string>(shell, {
    panel: createPanelState(store, layout, true),
    stage,
    drag: createDragController({ store, registry }),
    cardMenu,
    announce,
    page,
    dialogs: {
      showDelete: dialogs.confirmDelete,
      showEmptyTrash: dialogs.emptyTrash,
      showShareFallback: dialogs.shareFallback,
      showHistory: dialogs.history,
    },
    links: { copy: () => Promise.resolve(true), deepLink: (id) => `#/c/${id}` },
  });
  registry.onToolCalled((call) => void actions.toolCalled(call));
  const ids = (id: CardId) =>
    store
      .getState()
      .tree.children.find((child) => child.id === id)
      ?.children.map((child) => child.id) ?? [];
  return {
    shell,
    store,
    registry,
    actions,
    dialogs,
    stage,
    announce,
    focus,
    ids,
    setLost: (value: boolean) => {
      lost = value;
    },
  };
}

describe("card actions controller", () => {
  it("hands Open, Zoom out and Navigate to the stage", () => {
    const { actions, stage } = actionsOf();
    actions.open("a");
    actions.zoomOut();
    actions.navigate("b");
    expect(stage.open).toHaveBeenCalledWith("a");
    expect(stage.zoomOut).toHaveBeenCalled();
    expect(stage.navigate).toHaveBeenCalledWith("b", undefined);
  });

  it("renames, focuses and copies through ui calls", async () => {
    const { actions, store, registry } = actionsOf();
    const calls: string[] = [];
    registry.onToolCalled(({ detail }) => calls.push(`${detail.caller} ${detail.tool}`));
    actions.rename("a", "Alpha");
    actions.focus("b");
    actions.duplicate("b");
    await flush();
    const { tree, ui } = store.getState();
    expect(ui.focusId).toBe("b");
    expect(tree.children.map((child) => child.title)).toEqual(["Alpha", "Card 2", "Card 3"]);
    expect(calls).toEqual([
      "ui workspace.card.rename",
      "ui workspace.nav.focus",
      "ui workspace.card.copy",
    ]);
  });

  it("deletes a fresh leaf at once and focuses its next sibling's tile", async () => {
    const { actions, ids, focus } = actionsOf(["a2"]);
    actions.requestDelete("a1");
    await flush();
    expect(ids("a")).toEqual(["a2"]);
    expect(focus).toEqual(["tile a2"]);
  });

  it("asks before deleting a card with children, and focuses the heading when no tile shows", async () => {
    const { actions, dialogs, ids, focus } = actionsOf();
    actions.requestDelete("a");
    expect(dialogs.confirmDelete).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    expect(ids("a")).toEqual(["a1", "a2"]);
    actions.remove("a");
    await flush();
    expect(focus).toEqual(["heading"]);
  });

  it("runs a closing tab's call before its confirmed delete, and drops it with a cancelled one", async () => {
    const { actions, registry, ids } = actionsOf();
    const calls: string[] = [];
    registry.onToolCalled(({ detail }) => calls.push(detail.tool));
    const before = vi.fn(() => ({
      tool: "workspace.card.rename",
      args: { cardId: "b", title: "First" },
    }));
    actions.requestDelete("a", before);
    expect(before).not.toHaveBeenCalled();
    actions.remove("a");
    await flush();
    expect(calls).toEqual(["workspace.card.rename", "workspace.card.delete"]);
    const cancelled = actionsOf();
    cancelled.actions.requestDelete("a", before);
    cancelled.actions.requestDelete("a");
    cancelled.actions.remove("a");
    await flush();
    expect(before).toHaveBeenCalledTimes(1);
    expect(ids("a")).toEqual([]);
    expect(cancelled.ids("a")).toEqual([]);
  });

  it("Empty trash and History open the shell's dialogs", () => {
    const { actions, dialogs } = actionsOf();
    actions.requestEmptyTrash();
    actions.openHistory("a");
    expect(dialogs.emptyTrash).toHaveBeenCalled();
    expect(dialogs.history).toHaveBeenCalledWith("a");
  });

  it("Plus reveals the added card's tile with its title in edit mode", async () => {
    const { actions, ids, focus, setLost } = actionsOf(["id-2"]);
    setLost(false);
    const startEditing = vi.fn(() => true);
    const unbind = actions.bindTitle("id-2", () => ({ startEditing }));
    actions.addChild("a");
    await flush();
    expect(ids("a")).toContain("id-2");
    expect(focus).toEqual(["tile id-2"]);
    expect(startEditing).toHaveBeenCalledTimes(1);
    unbind();
    expect(actions.hasTitle("id-2")).toBe(false);
  });

  it("an add from elsewhere moves focus only when it was lost, then to the icon or the heading", async () => {
    const kept = actionsOf();
    kept.setLost(false);
    await kept.registry.callTool("workspace.card.create", { parentId: "a" }, "ui");
    await flush();
    expect(kept.focus).toEqual([]);
    const icon = actionsOf(["icon id-2"]);
    await icon.registry.callTool("workspace.card.create", { parentId: "a" }, "ui");
    await flush();
    expect(icon.focus).toEqual(["icon id-2"]);
    const heading = actionsOf();
    await heading.registry.callTool("workspace.card.create", { parentId: "a" }, "ui");
    await flush();
    expect(heading.focus).toEqual(["heading"]);
  });

  it("a lost-focus add from elsewhere focuses the new tile without editing its title (decision 271)", async () => {
    const { actions, registry, focus } = actionsOf(["id-2"]);
    const startEditing = vi.fn(() => true);
    actions.bindTitle("id-2", () => ({ startEditing }));
    await registry.callTool("workspace.card.create", { parentId: "a" }, "ui");
    await flush();
    expect(focus).toEqual(["tile id-2"]);
    expect(startEditing).not.toHaveBeenCalled();
  });

  it("Plus edits the added card's title when focus was lost too", async () => {
    const { actions, focus } = actionsOf(["id-2"]);
    const startEditing = vi.fn(() => true);
    actions.bindTitle("id-2", () => ({ startEditing }));
    actions.addChild("a");
    await flush();
    expect(focus).toEqual(["tile id-2"]);
    expect(startEditing).toHaveBeenCalledTimes(1);
  });

  it("a recommended action's add edits the added card's title like Plus (decision 271)", async () => {
    const { actions, registry, shell, focus } = actionsOf(["id-2", "id-3"]);
    const startEditing = vi.fn(() => true);
    const later = vi.fn(() => true);
    actions.bindTitle("id-2", () => ({ startEditing }));
    actions.bindTitle("id-3", () => ({ startEditing: later }));
    const action: RecommendedAction = {
      label: "Add note",
      icon: { name: "plus" },
      tool: { name: "workspace.card.create", args: { parentId: "a" } },
    };
    await runRecommended(registry, shell.config.strings, {} as FullContext, action);
    await flush();
    expect(focus).toEqual(["tile id-2"]);
    expect(startEditing).toHaveBeenCalledTimes(1);
    await registry.callTool("workspace.card.create", { parentId: "a" }, "ui");
    await flush();
    expect(later).not.toHaveBeenCalled();
  });

  it("the empty container's Add card (onClick, ctx.addChild) edits the added card's title (decision 271)", async () => {
    const { actions, registry, store, shell, focus } = actionsOf(["id-2", "id-3"]);
    const startEditing = vi.fn(() => true);
    const later = vi.fn(() => true);
    actions.bindTitle("id-2", () => ({ startEditing }));
    actions.bindTitle("id-3", () => ({ startEditing: later }));
    const host = {
      store,
      registry,
      mountLayout: () => ({ unmount: () => undefined }),
      mountChildIcons: () => ({ unmount: () => undefined }),
    };
    const ctx = contextBuilderFor(host, "b", "full").build(store.getState());
    if (!ctx) throw new Error("no context for b");
    const addCard = containerActions(ctx).find((action) => action.label === "Add card");
    if (!addCard) throw new Error("no Add card action");
    expect(await runRecommended(registry, shell.config.strings, ctx, addCard)).toBe("");
    await flush();
    expect(focus).toEqual(["tile id-2"]);
    expect(startEditing).toHaveBeenCalledTimes(1);
    ctx.addChild();
    await flush();
    expect(later).not.toHaveBeenCalled();
  });

  describe("the card Plus added (spec 03-views §3.1: the tabs strip activates it)", () => {
    const entry = { label: "", icon: { name: "plus" }, picker: false, upload: false } as const;
    const link = { ...entry, type: "link", picker: true };
    const linkTo = (ref: CardId, parentId: CardId = "a") => ({
      parentId,
      type: "link",
      data: { target: { ref } },
    });
    const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };
    let unregister: () => void = () => undefined;
    beforeAll(() => {
      unregister = registerCardType({
        type: "link",
        label: "Link",
        icon: { name: "link" },
        defaultData: () => ({}),
        isValid: (data): data is JsonValue => typeof data === "object",
        acceptsChildren: false,
        summarize: () => ({ text: "" }),
        views: { thumbnail: VIEW, full: VIEW },
      });
    });
    afterAll(() => unregister());
    /** Card actions with a link picker that opens (its dialog is the shell's). */
    const withPicker = () => {
      const setup = actionsOf();
      setup.registry.register({
        name: "ui.linkPicker.open",
        title: "Link",
        description: "Opens the link picker.",
        inputSchema: {
          type: "object",
          properties: { parentId: { type: "string" } },
          required: ["parentId"],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        exposedTo: ["ui"],
        handler: () => ({}),
      });
      return setup;
    };

    it("is reported by its id for a type", async () => {
      const { actions } = actionsOf();
      const added = vi.fn();
      actions.add("a", { ...entry, type: "container" }, added);
      await flush();
      expect(added.mock.calls).toEqual([["id-2"]]);
    });

    it("is not reported when the add is refused", async () => {
      const { actions, registry } = actionsOf();
      const added = vi.fn();
      actions.add("gone", { ...entry, type: "container" }, added);
      await flush();
      await registry.callTool("workspace.card.create", { parentId: "a" }, "ui");
      await flush();
      expect(added).not.toHaveBeenCalled();
    });

    it("is the link the picker makes, not another card added meanwhile", async () => {
      const { actions, registry } = withPicker();
      const added = vi.fn();
      actions.add("a", link, added);
      await flush();
      await registry.callTool("workspace.card.create", { parentId: "a" }, "assistant");
      await registry.callTool("workspace.card.create", { parentId: "a" }, "ui");
      expect(added).not.toHaveBeenCalled();
      const made = await registry.callTool("workspace.card.create", linkTo("b"), "ui");
      expect(added.mock.calls).toEqual([[(made.structuredContent as { id: string }).id]]);
      await registry.callTool("workspace.card.create", linkTo("a2"), "ui");
      expect(added).toHaveBeenCalledTimes(1);
    });

    it("is dropped when the picker opens again for something else", async () => {
      const { actions, registry } = withPicker();
      const added = vi.fn();
      actions.add("a", link, added);
      await flush();
      actions.openPicker({ mode: "link", parentId: "a" });
      await flush();
      await registry.callTool("workspace.card.create", linkTo("b"), "ui");
      expect(added).not.toHaveBeenCalled();
    });
  });

  it("toolCalled reports only ui adds", () => {
    const { actions } = actionsOf();
    const call = (tool: string, caller: "ui" | "assistant") =>
      actions.toolCalled({
        detail: { tool, caller, isError: true },
        result: { content: [], isError: true },
        args: {},
      });
    expect(call("workspace.card.create", "ui")).toBe(true);
    expect(call("workspace.card.create", "assistant")).toBe(false);
    expect(call("workspace.card.rename", "ui")).toBe(false);
  });

  it("binds titles as rename targets; the last binding wins and only its own unbind removes it", () => {
    const { actions } = actionsOf();
    const first = vi.fn(() => true);
    const second = vi.fn(() => false);
    const unbindFirst = actions.bindTitle("a", () => ({ startEditing: first }));
    const unbindSecond = actions.bindTitle("a", () => ({ startEditing: second }));
    unbindFirst();
    expect(actions.hasTitle("a")).toBe(true);
    expect(actions.startRename("a")).toBe(false);
    expect(second).toHaveBeenCalled();
    unbindSecond();
    expect(actions.hasTitle("a")).toBe(false);
    expect(actions.startRename("a")).toBe(false);
  });

  it("Share copies the link until ui.share.open exists, then the snapshot follows the registry", () => {
    const { actions, registry } = actionsOf();
    const stop = actions.start();
    expect(actions.snapshot().shareOpens).toBe(false);
    expect(actions.shareTool()).toBe("workspace.share.copyLink");
    const off = registerShareTools(registry, {
      open: () => undefined,
      grant: () => Promise.resolve({ id: "g", role: "viewer" }),
      revoke: () => Promise.resolve(),
      createLink: () => Promise.resolve({ id: "l", role: "viewer", url: "", expiresAt: null }),
    });
    expect(actions.snapshot().shareOpens).toBe(true);
    expect(actions.shareTool()).toBe("ui.share.open");
    off();
    expect(actions.snapshot().shareOpens).toBe(false);
    stop();
  });

  it("a refused clipboard shows the link the copy made, which names the workspace", async () => {
    const { actions, registry, dialogs } = actionsOf();
    const url = "https://app.test/#/w/w1/c/a";
    const refused = refuse("clipboardUnavailable", `The link is ${url}`, { url });
    vi.spyOn(registry, "callTool").mockResolvedValue(errorResult(new ToolError(refused)));
    expect(await actions.share("a")).toBe(false);
    expect(dialogs.shareFallback).toHaveBeenCalledWith(url);
  });

  it("reason and code read the registry's refusal", () => {
    const { actions } = actionsOf();
    expect(actions.reason("workspace.card.rename", { cardId: "a", title: "x" })).toBeNull();
    expect(actions.code("workspace.card.rename", { cardId: "gone", title: "x" })).toBe("notFound");
  });
});
