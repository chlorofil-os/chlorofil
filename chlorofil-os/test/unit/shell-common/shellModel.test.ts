/** The shell model's `start` (shell-common/shellModel.ts): the hash sync and late capabilities. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPageHolds, type Value } from "@/core";
import { ROOT_ID } from "@/core/model";
import { EMPTY_WATCHES } from "@/core/notifications";
import { createShellModel, type ShellPage } from "@/shell-common/shellModel";
import { build, harness, registerTestTypes } from "../core/fixtures";
import { bootOf, flush } from "./fixtures";

registerTestTypes();

const page: ShellPage = {
  stage: { stage: () => null, tile: () => null, apply: (change) => change() },
  actions: {
    frame: (run) => run(),
    focusLost: () => false,
    focusHeading: () => undefined,
    focusNeighbour: () => false,
    focusAdded: () => false,
    focusAddedIcon: () => false,
  },
  menuAnchor: () => undefined,
  dock: { intoDock: () => undefined, toTile: () => undefined },
  show: (focus) => {
    focus();
    return Promise.resolve();
  },
};

let at = "";
let hashListeners: Set<() => void>;
const go = (hash: string) => {
  at = hash;
  for (const listener of [...hashListeners]) listener();
};

beforeEach(() => {
  hashListeners = new Set();
  vi.stubGlobal("location", {
    get hash() {
      return at;
    },
    set hash(next: string) {
      at = next;
    },
  });
  vi.stubGlobal("history", {
    state: null,
    replaceState: (_state: unknown, _title: string, next: string) => {
      at = next;
    },
  });
  vi.stubGlobal("window", {
    addEventListener: (_type: string, listener: () => void) => hashListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => hashListeners.delete(listener),
  });
  vi.stubGlobal("document", {
    documentElement: { toggleAttribute: () => undefined, removeAttribute: () => undefined },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A backend whose capabilities (sharing, notifications) are not known until `arrive()`. */
function lateBackend() {
  let on = false;
  const listeners = new Set<() => void>();
  const services = {
    workspaceId: "w",
    notifications: { available: () => on },
    onCapabilities: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const arrive = () => {
    on = true;
    for (const listener of [...listeners]) listener();
  };
  return { arrive, storage: { services, share: { available: () => on } } };
}

function startShell(hash: string, storage = {}, options = {}) {
  at = hash;
  const own = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
  const shell = createShellModel(
    bootOf(own, storage),
    { assistant: { options: false }, holds: createPageHolds() },
    page,
  );
  const stop = shell.start(new EventTarget() as HTMLElement, options);
  return { shell, stop, focusId: () => own.store.getState().ui.focusId };
}

describe("the shell model's start", () => {
  it("follows the URL until its stop", () => {
    const { stop, focusId } = startShell("#/c/a");
    expect(focusId()).toBe("a");
    expect(at).toBe("#/w/w/c/a");
    go("#/w/w/c/b");
    expect(focusId()).toBe("b");
    stop();
    go("#/w/w/c/a");
    expect(focusId()).toBe("b");
  });

  it("leaves the URL alone with hash: false, also when capabilities arrive", () => {
    const { arrive, storage } = lateBackend();
    const { focusId } = startShell("#/c/a", storage, { hash: false });
    arrive();
    expect(focusId()).toBe(ROOT_ID);
    expect(at).toBe("#/c/a");
  });

  it("redeems share links and asks for new tools once the capabilities arrive", async () => {
    const { arrive, storage } = lateBackend();
    const { shell, stop } = startShell("#/c/a", storage);
    const redeem = vi.fn(() => Promise.resolve("expired" as const));
    Object.assign(shell.workspaces ?? {}, { redeem });
    const version = shell.capsVersion.get();
    arrive();
    expect(shell.capsVersion.get()).not.toBe(version);
    go("#/s/token");
    await flush();
    expect(redeem).toHaveBeenCalledWith("token");
    stop();
    expect(hashListeners.size).toBe(0);
  });

  it("opens Notification settings from its URL while the backend offers them", () => {
    const { arrive, storage } = lateBackend();
    const { shell, focusId } = startShell("#/c/a", storage);
    go("#/settings/channels");
    expect(focusId()).toBe(ROOT_ID);
    expect(at).toBe("#/w/w");
    expect(shell.dialogs.snapshot().sheet).toBeNull();
    arrive();
    go("#/w/w/c/a");
    go("#/settings/channels");
    expect(at).toBe("#/w/w/c/a");
    expect(shell.dialogs.snapshot().sheet).toBe("notifications");
  });

  it("offers what each workspace's backend has after a switch", async () => {
    const { arrive, storage } = lateBackend();
    arrive();
    const { shell, stop } = startShell("#/c/a");
    const redeem = vi.fn(() => Promise.resolve("expired" as const));
    Object.assign(shell.workspaces ?? {}, { redeem });
    const show = (workspace: object) =>
      (shell.workspaces?.storage as unknown as Value<object>).set({ workspace });
    expect(shell.share.available()).toBe(false);
    expect(shell.watches.get()).toBe(EMPTY_WATCHES);
    const watches = { loaded: true, items: [] };
    show({
      ...storage,
      services: {
        ...storage.services,
        notifications: { available: () => true, watches: { get: () => watches } },
      },
    });
    expect(shell.share.available()).toBe(true);
    expect(shell.watches.get()).toBe(watches);
    go("#/s/token");
    await flush();
    expect(redeem).toHaveBeenCalledTimes(1);
    show({});
    expect(shell.share.available()).toBe(false);
    await expect(shell.share.grants("a")).rejects.toThrow("No sharing");
    stop();
  });

  it("keeps a share link's redemption when it opens another workspace", async () => {
    const { arrive, storage } = lateBackend();
    const { shell, stop, focusId } = startShell("#/c/a", storage);
    const next = lateBackend();
    const redeem = vi.fn(() => {
      (shell.workspaces?.storage as unknown as Value<object>).set({ workspace: next.storage });
      next.arrive();
      return Promise.resolve({ cardId: "b" });
    });
    Object.assign(shell.workspaces ?? {}, { redeem });
    arrive();
    go("#/s/token");
    await flush();
    expect(redeem).toHaveBeenCalledTimes(1);
    expect(focusId()).toBe("b");
    stop();
  });

  it("moves focus to the stage once the last conflict is settled", () => {
    const lost = vi.spyOn(page.actions, "focusLost").mockReturnValue(true);
    const focusHeading = vi.spyOn(page.actions, "focusHeading");
    const { shell, stop } = startShell("#/c/a");
    shell.dialogs.showConflicts();
    expect(focusHeading).not.toHaveBeenCalled();
    shell.dialogs.close("conflicts");
    expect(focusHeading).toHaveBeenCalledTimes(1);
    lost.mockReturnValue(false);
    shell.dialogs.showConflicts();
    shell.dialogs.close("conflicts");
    expect(focusHeading).toHaveBeenCalledTimes(1);
    stop();
  });
});
