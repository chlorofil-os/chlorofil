/**
 * The notification inbox's controller (spec 05-shell §5, plan decisions 222, 229): on while the
 * mount offers an available notifications API (read on start and `recheck`), its sheet tools,
 * which notification opens its card and opening it.
 */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import type { NotificationsApi, UserEvent } from "@/core/browser/services";
import type { ServerNotification } from "@/core/notifications";
import type { ShellContext } from "@/shell-common/controller";
import { createInboxController, type InboxSource } from "@/shell-common/inboxController";
import { shellConfigOf } from "@/shell-common/strings";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

/** A notifications API with an empty inbox; `on` decides whether it is available. */
function fakeApi(on = { available: true }) {
  const listeners = new Set<(event: UserEvent) => void>();
  const api = {
    available: () => on.available,
    inbox: vi.fn(() => Promise.resolve({ items: [], next: null, unread: 0 })),
    markRead: vi.fn((which: { ids?: readonly string[] }) => Promise.resolve(which.ids ?? [])),
    remove: vi.fn(() => Promise.resolve()),
    onEvent: vi.fn((listener: (event: UserEvent) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }),
  };
  return { api: api as unknown as NotificationsApi, mock: api, listeners, on };
}

const NOTE: ServerNotification = {
  id: "n1",
  workspaceId: "ws-1",
  kind: "mention",
  level: "info",
  text: "You were mentioned",
  cardId: "a",
  createdAt: "2026-10-01T00:00:00.000Z",
  readAt: null,
};

/** An inbox controller over root > a whose source the test sets. */
function inboxOf(initial: InboxSource | null) {
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const shell: ShellContext = {
    store,
    registry,
    layout: DEFAULT_LAYOUT_OPTIONS,
    config: shellConfigOf(),
  };
  let source = initial;
  const dialogs = { showSheet: vi.fn(), close: vi.fn() };
  const afterOpen = vi.fn();
  const inbox = createInboxController(shell, {
    source: () => source,
    workspaceId: () => "ws-1",
    workspaces: null,
    dialogs,
    afterOpen,
  });
  const names = () => new Set(registry.listTools("ui").map((tool) => tool.name));
  return {
    store,
    registry,
    inbox,
    dialogs,
    afterOpen,
    names,
    offer: (next: InboxSource | null) => {
      source = next;
    },
  };
}

describe("inbox controller", () => {
  it("is off before start and without a source", () => {
    const { inbox, names } = inboxOf(null);
    expect(inbox.snapshot()).toEqual({ api: null, model: null });
    inbox.start();
    expect(inbox.snapshot().model).toBeNull();
    expect(names().has("ui.inbox.open")).toBe(false);
  });

  it("turns on with an available API: the stream, the sheet tools, the model", async () => {
    const { api, mock } = fakeApi();
    const { inbox, names, registry, dialogs } = inboxOf({
      notifications: api,
      workspaceId: "ws-1",
    });
    const stop = inbox.start();
    expect(inbox.snapshot().api).toBe(api);
    expect(inbox.snapshot().model).not.toBeNull();
    expect(mock.onEvent).toHaveBeenCalledOnce();
    expect(names().has("ui.inbox.open")).toBe(true);
    await registry.callTool("ui.inbox.open", {}, "ui");
    expect(dialogs.showSheet).toHaveBeenCalledWith("inbox");
    await registry.callTool("ui.notifications.open", {}, "ui");
    expect(dialogs.showSheet).toHaveBeenCalledWith("notifications");
    stop();
    expect(inbox.snapshot().model).toBeNull();
    expect(names().has("ui.inbox.open")).toBe(false);
  });

  it("keeps the inbox for the same API on recheck and turns off when it goes", () => {
    const { api, on } = fakeApi({ available: false });
    const { inbox, names } = inboxOf({ notifications: api, workspaceId: "ws-1" });
    inbox.start();
    expect(inbox.snapshot().model).toBeNull();
    on.available = true;
    inbox.recheck();
    const model = inbox.snapshot().model;
    expect(model).not.toBeNull();
    inbox.recheck();
    expect(inbox.snapshot().model).toBe(model);
    on.available = false;
    inbox.recheck();
    expect(inbox.snapshot().model).toBeNull();
    expect(names().has("ui.inbox.open")).toBe(false);
  });

  it("gets a new inbox for another API", () => {
    const first = fakeApi();
    const second = fakeApi();
    const { inbox, offer } = inboxOf({ notifications: first.api, workspaceId: "ws-1" });
    inbox.start();
    const model = inbox.snapshot().model;
    offer({ notifications: second.api, workspaceId: "ws-1" });
    inbox.recheck();
    expect(inbox.snapshot().api).toBe(second.api);
    expect(inbox.snapshot().model).not.toBe(model);
    expect(first.listeners.size).toBe(0);
  });

  it("opens a notification's card here, marked read, the sheet closed", async () => {
    const { api, mock } = fakeApi();
    const { inbox, store, dialogs, afterOpen } = inboxOf({
      notifications: api,
      workspaceId: "ws-1",
    });
    inbox.start();
    expect(inbox.opens(NOTE)).toBe(true);
    expect(inbox.opens({ ...NOTE, cardId: "gone" })).toBe(false);
    expect(inbox.opens({ ...NOTE, workspaceId: "ws-2" })).toBe(false);
    const withoutCard: ServerNotification = {
      id: NOTE.id,
      kind: NOTE.kind,
      level: NOTE.level,
      text: NOTE.text,
      createdAt: NOTE.createdAt,
      readAt: null,
    };
    expect(inbox.opens(withoutCard)).toBe(false);
    inbox.openCard(NOTE);
    expect(mock.markRead).toHaveBeenCalledWith({ ids: ["n1"] });
    expect(dialogs.close).toHaveBeenCalledWith("sheet", "inbox");
    await vi.waitFor(() => expect(afterOpen).toHaveBeenCalled());
    expect(store.getState().ui.focusId).toBe("a");
  });
});
