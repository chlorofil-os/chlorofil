/**
 * The dialog queue's controller (spec 05-shell §4.4–§4.6, 06-persistence-sync §3, 07-commands §4,
 * plan decisions 222, 229): the slots and their requests, the confirmations' answers, the
 * registry's confirmation queue, and the imperative drawer that keeps a shell's dialogs in step.
 */
import { describe, expect, it, vi } from "vitest";
import type { ConfirmHandler, ConfirmRequest } from "@/core";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { ShellContext } from "@/shell-common/controller";
import {
  createDialogController,
  type DrawnDialog,
  drawDialogs,
} from "@/shell-common/dialogController";
import type { PendingDelete, PendingImport } from "@/shell-common/dialogs";
import { shellConfigOf } from "@/shell-common/strings";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

/** A dialog controller over root > a, its confirm handler captured when started. */
function dialogsOf() {
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const shell: ShellContext = {
    store,
    registry,
    layout: DEFAULT_LAYOUT_OPTIONS,
    config: shellConfigOf(),
  };
  let handler: ConfirmHandler | null = null;
  vi.spyOn(registry, "setConfirmHandler").mockImplementation((next) => {
    handler = next;
  });
  const remove = vi.fn();
  const runImport = vi.fn();
  const dialogs = createDialogController(shell, { remove, runImport });
  return {
    registry,
    dialogs,
    remove,
    runImport,
    ask: (request: ConfirmRequest) => {
      if (!handler) throw new Error("no confirm handler");
      return handler(request);
    },
    handler: () => handler,
  };
}

const PENDING: PendingDelete = { id: "a", title: "A", count: 1, links: 0, permanent: true };
const IMPORT: PendingImport = { file: { tree: null }, n: 2, m: 3 };
const request = (
  caller: ConfirmRequest["caller"],
  tool = "workspace.card.add",
): ConfirmRequest => ({
  tool,
  title: "Add card",
  caller,
  args: {},
});

describe("dialog slots", () => {
  it("open with their request, close, and a stale close leaves a newer request open", () => {
    const { dialogs } = dialogsOf();
    const changes = vi.fn();
    dialogs.subscribe(changes);
    dialogs.showSettings("a");
    expect(dialogs.snapshot().settings).toBe("a");
    dialogs.showHistory("a");
    dialogs.close("settings");
    expect(dialogs.snapshot()).toMatchObject({ settings: null, history: "a" });
    dialogs.showSheet("notifications");
    dialogs.close("sheet", "inbox");
    expect(dialogs.snapshot().sheet).toBe("notifications");
    dialogs.close("sheet", "notifications");
    expect(dialogs.snapshot().sheet).toBeNull();
    const before = dialogs.snapshot();
    dialogs.close("conflicts");
    expect(dialogs.snapshot()).toBe(before);
    expect(changes).toHaveBeenCalledTimes(5);
  });

  it("gives every picker request a new key", () => {
    const { dialogs } = dialogsOf();
    dialogs.showPicker({ mode: "move", cardId: "a" });
    const first = dialogs.snapshot().picker;
    dialogs.showPicker({ mode: "move", cardId: "a" });
    const second = dialogs.snapshot().picker;
    expect(first?.key).not.toBe(second?.key);
    expect(second).toMatchObject({ mode: "move", cardId: "a" });
  });

  it("runs a confirmed delete, Empty trash and import after closing their dialog", () => {
    const { registry, dialogs, remove, runImport } = dialogsOf();
    const call = vi.spyOn(registry, "callTool").mockResolvedValue({ content: [], isError: false });
    dialogs.showDelete(PENDING);
    dialogs.confirmDelete(PENDING);
    expect(dialogs.snapshot().delete).toBeNull();
    expect(remove).toHaveBeenCalledWith("a");

    dialogs.showEmptyTrash();
    dialogs.confirmEmptyTrash();
    expect(dialogs.snapshot().emptyTrash).toBe(false);
    expect(call).toHaveBeenCalledWith("workspace.trash.empty", {}, "ui");

    dialogs.showImport(IMPORT);
    dialogs.confirmImport(IMPORT, "new");
    expect(dialogs.snapshot().import).toBeNull();
    expect(runImport).toHaveBeenCalledWith(IMPORT.file, "new");
  });
});

describe("the registry's confirmation", () => {
  it("is handled only while started; a stop declines the open request", async () => {
    const { dialogs, ask, handler } = dialogsOf();
    expect(handler()).toBeNull();
    const stop = dialogs.start();
    const answer = ask(request("assistant"));
    expect(dialogs.snapshot().confirm?.caller).toBe("assistant");
    stop();
    await expect(answer).resolves.toBe(false);
    expect(handler()).toBeNull();
    expect(dialogs.snapshot().confirm).toBeNull();
  });

  it("answers the open request, and a newer request declines the older", async () => {
    const { dialogs, ask } = dialogsOf();
    dialogs.start();
    const first = ask(request("assistant"));
    const second = ask(request("card:x"));
    await expect(first).resolves.toBe(false);
    expect(dialogs.snapshot().confirm?.caller).toBe("card:x");
    dialogs.answerConfirm(true);
    await expect(second).resolves.toBe(true);
    expect(dialogs.snapshot().confirm).toBeNull();
  });

  it("answers with session or always when confirmed that way (decision 265)", async () => {
    const { dialogs, ask } = dialogsOf();
    dialogs.start();
    const sessionReq = ask({ ...request("external", "workspace.card.rename"), remember: true });
    dialogs.answerConfirm("session");
    await expect(sessionReq).resolves.toBe("session");

    const alwaysReq = ask({ ...request("external", "workspace.card.rename"), remember: true });
    dialogs.answerConfirm("always");
    await expect(alwaysReq).resolves.toBe("always");
  });

  it("declines by caller kind only, and closing the slot declines", async () => {
    const { dialogs, ask } = dialogsOf();
    dialogs.start();
    const fromCard = ask(request("card:x"));
    dialogs.declineConfirm("assistant");
    expect(dialogs.snapshot().confirm).not.toBeNull();
    dialogs.declineConfirm("card");
    await expect(fromCard).resolves.toBe(false);
    const fromAssistant = ask(request("assistant"));
    dialogs.close("confirm");
    await expect(fromAssistant).resolves.toBe(false);
  });
});

describe("a cancelled call's confirmation (decision 307)", () => {
  it("closes unanswered when its signal aborts, and not a newer request", async () => {
    const { dialogs, handler } = dialogsOf();
    dialogs.start();
    const ask = handler();
    if (!ask) throw new Error("no confirm handler");
    const first = new AbortController();
    const answer = ask(request("external", "workspace.card.rename"), { signal: first.signal });
    expect(dialogs.snapshot().confirm?.tool).toBe("workspace.card.rename");
    first.abort();
    await expect(answer).resolves.toBe(false);
    expect(dialogs.snapshot().confirm).toBeNull();

    const older = new AbortController();
    const stale = ask(request("external"), { signal: older.signal });
    const newer = ask(request("assistant"));
    await expect(stale).resolves.toBe(false);
    older.abort();
    expect(dialogs.snapshot().confirm?.caller).toBe("assistant");
    dialogs.answerConfirm(true);
    await expect(newer).resolves.toBe(true);
  });

  it("never opens for a signal already aborted", async () => {
    const { dialogs, handler } = dialogsOf();
    dialogs.start();
    const gone = new AbortController();
    gone.abort();
    await expect(handler()?.(request("external"), { signal: gone.signal })).resolves.toBe(false);
    expect(dialogs.snapshot().confirm).toBeNull();
  });
});

/** A drawn dialog that records its close and lets the test close it as the user would. */
function fakeDialog() {
  const listeners: (() => void)[] = [];
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    for (const listener of listeners) listener();
  };
  const dialog: DrawnDialog = {
    close: vi.fn(close),
    whenClosed: (listener) => void listeners.push(listener),
  };
  return { dialog, isOpen: () => open, userClose: close };
}

describe("drawDialogs", () => {
  it("draws an opened slot, redraws a replaced request and takes a closed one down", () => {
    const { dialogs } = dialogsOf();
    const drawn: ReturnType<typeof fakeDialog>[] = [];
    const settings = vi.fn(() => {
      const made = fakeDialog();
      drawn.push(made);
      return made.dialog;
    });
    const stop = drawDialogs(dialogs, { settings });
    expect(settings).not.toHaveBeenCalled();
    dialogs.showSettings("a");
    expect(settings).toHaveBeenLastCalledWith("a");
    dialogs.showSettings(ROOT_ID);
    expect(drawn[0]?.isOpen()).toBe(false);
    expect(drawn[1]?.isOpen()).toBe(true);
    expect(dialogs.snapshot().settings).toBe(ROOT_ID);
    dialogs.close("settings");
    expect(drawn[1]?.isOpen()).toBe(false);
    dialogs.showSettings("a");
    stop();
    expect(drawn[2]?.isOpen()).toBe(false);
  });

  it("closes the slot when the user closes its dialog or it cannot be drawn", () => {
    const { dialogs } = dialogsOf();
    const made = fakeDialog();
    drawDialogs(dialogs, { history: () => made.dialog, share: () => null });
    dialogs.showHistory("a");
    made.userClose();
    expect(dialogs.snapshot().history).toBeNull();
    dialogs.showShare("a");
    expect(dialogs.snapshot().share).toBeNull();
  });

  it("draws boolean slots while true", () => {
    const { dialogs } = dialogsOf();
    const made = fakeDialog();
    const emptyTrash = vi.fn(() => made.dialog);
    drawDialogs(dialogs, { emptyTrash });
    dialogs.showEmptyTrash();
    expect(emptyTrash).toHaveBeenCalledWith(true);
    dialogs.close("emptyTrash");
    expect(made.isOpen()).toBe(false);
  });
});
