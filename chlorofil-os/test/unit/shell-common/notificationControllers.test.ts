/**
 * The Notifications settings' controllers (spec 05-shell §5, decision 126) over a fake API: the
 * preferences, push, a channel list, the forms that edit and add a channel, and the watched cards.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { type CommandRegistry, createStore } from "@/core";
import * as push from "@/core/browser/push";
import type { NotificationsApi } from "@/core/browser/services";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { type Channel, type Connector, EMPTY_WATCHES } from "@/core/notifications";
import { ProblemError } from "@/core/sync/problem";
import { reducer } from "@/core/workspace";
import {
  createAddChannel,
  createChannelSection,
  createEditChannel,
} from "@/shell-common/channelsController";
import {
  createNotificationSettingsController,
  createWatchingController,
} from "@/shell-common/notificationSettingsController";
import { DEFAULT_SHELL_STRINGS as S, fill, shellConfigOf } from "@/shell-common/strings";
import { build, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();
afterEach(() => vi.restoreAllMocks());

const HOOK = {
  kind: "webhook",
  title: "Webhook",
  connect: "form",
  targets: ["user", "workspace"],
  configSchema: {
    type: "object",
    properties: { url: { type: "string" }, key: { type: "string" } },
    required: ["url", "key"],
  },
  secretFields: ["key"],
} as unknown as Connector;
const MAIL = {
  kind: "mail",
  title: "Mail",
  connect: "form",
  targets: ["user"],
} as unknown as Connector;
const CHANNEL = {
  id: "c1",
  kind: "webhook",
  title: "Ops",
  enabled: true,
  config: { url: "https://x.test" },
} as unknown as Channel;
const PREFS = { matrix: {}, digest: "daily" };

/** An API that lists `CHANNEL`; `over` replaces its methods. */
function apiOf(over: Record<string, unknown> = {}) {
  const api = {
    connectors: () => [HOOK, MAIL],
    vapidPublicKey: () => "key",
    preferences: () => Promise.resolve(PREFS),
    setPreferences: vi.fn((prefs: unknown) => Promise.resolve(prefs)),
    addPushSubscription: vi.fn(() => Promise.resolve()),
    removePushSubscription: vi.fn(() => Promise.resolve()),
    channels: vi.fn(() => Promise.resolve([CHANNEL])),
    testChannel: () => Promise.resolve(),
    removeChannel: () => Promise.resolve(),
    addChannel: vi.fn(() => Promise.resolve(CHANNEL)),
    updateChannel: vi.fn(() => Promise.resolve(CHANNEL)),
    watches: {
      get: () => EMPTY_WATCHES,
      subscribe: () => () => undefined,
      refresh: vi.fn(() => Promise.resolve()),
    },
    ...over,
  };
  return { api: api as unknown as NotificationsApi, mocks: api };
}

const shellOf = (registry = {} as CommandRegistry) => ({
  store: createStore(reducer, build(["a", ROOT_ID])),
  registry,
  layout: DEFAULT_LAYOUT_OPTIONS,
  config: shellConfigOf(),
});

describe("the Notifications settings sheet (spec 05-shell §5)", () => {
  const sheetOf = (over: Record<string, unknown> = {}) => {
    vi.spyOn(push, "pushSupported").mockReturnValue(true);
    vi.spyOn(push, "pushEndpoint").mockResolvedValue(null);
    const { api, mocks } = apiOf(over);
    const sheet = createNotificationSettingsController(shellOf(), api);
    sheet.start();
    return { sheet, mocks };
  };

  it("reads the preferences, the watches and push on start", async () => {
    const { sheet, mocks } = sheetOf();
    expect(sheet.snapshot().push).toBe("unknown");
    await flush();
    expect(sheet.snapshot()).toMatchObject({ prefs: PREFS, push: "off", failure: null });
    expect(mocks.watches.refresh).toHaveBeenCalledOnce();
  });

  it("saves the draft, and drops incomplete quiet hours", async () => {
    const { sheet, mocks } = sheetOf();
    await flush();
    const { columns } = sheet.snapshot();
    sheet.setDigest("hourly");
    sheet.setDigest("never");
    sheet.setQuiet({ start: "22:00" });
    expect(sheet.snapshot().prefs.quietHours?.start).toBe("22:00");
    expect(sheet.snapshot().columns).toBe(columns);
    sheet.savePrefs();
    await flush();
    expect(mocks.setPreferences).toHaveBeenCalledWith({ matrix: {}, digest: "hourly" });
    expect(sheet.snapshot().status).toBe(S.preferencesSaved);
  });

  it("shows a failed read", async () => {
    const { sheet } = sheetOf({ preferences: () => Promise.reject(new Error("offline")) });
    await flush();
    expect(sheet.snapshot().failure).toBe(fill(S.settingsFailed, { message: "offline" }));
  });

  it("turns push on, and keeps the browser's refusal", async () => {
    const { sheet, mocks } = sheetOf();
    const subscribe = vi.spyOn(push, "subscribePush").mockResolvedValue({ state: "denied" });
    sheet.enablePush();
    await flush();
    expect(sheet.snapshot().push).toBe("denied");
    subscribe.mockResolvedValue({ state: "subscribed", subscription: {} } as unknown as Awaited<
      ReturnType<typeof push.subscribePush>
    >);
    sheet.enablePush();
    await flush();
    expect(sheet.snapshot()).toMatchObject({ push: "on", status: S.pushOn });
    expect(mocks.addPushSubscription).toHaveBeenCalledOnce();
  });
});

describe("a channel list", () => {
  const sectionOf = (over: Record<string, unknown> = {}, optional = false) => {
    const { api, mocks } = apiOf(over);
    const heard = { onList: vi.fn(), onStatus: vi.fn(), onFailure: vi.fn() };
    const section = createChannelSection({
      api,
      strings: S,
      target: "workspace",
      connectors: [HOOK, MAIL],
      optional,
      ...heard,
    });
    return { section, mocks, stop: section.start(), ...heard };
  };

  it("lists the channels, and offers the target's connectors", async () => {
    const { section, onList } = sectionOf();
    await flush();
    expect(section.snapshot().channels).toEqual([CHANNEL]);
    expect(onList).toHaveBeenCalledWith([CHANNEL]);
    expect(section.choices).toEqual([HOOK]);
    expect(section.connectorOf(CHANNEL)).toBe(HOOK);
  });

  it("closes the edit form, and reads the list again only after a save", async () => {
    const { section, mocks, onStatus } = sectionOf();
    await flush();
    section.toggleEdit(CHANNEL);
    expect(section.snapshot().editing).toBe("c1");
    section.edited(null);
    expect(section.snapshot().editing).toBeNull();
    expect(mocks.channels).toHaveBeenCalledOnce();
    section.edited(CHANNEL);
    expect(mocks.channels).toHaveBeenCalledTimes(2);
    expect(onStatus).toHaveBeenCalledWith(fill(S.channelSaved, { title: "Ops" }));
  });

  it("hides an optional list refused for access, and reports any other failure", async () => {
    const refused = new ProblemError({ status: 403 } as ConstructorParameters<
      typeof ProblemError
    >[0]);
    const channels = () => Promise.reject(refused);
    const optional = sectionOf({ channels }, true);
    const needed = sectionOf({ channels });
    await flush();
    expect(optional.section.snapshot().hidden).toBe(true);
    expect(optional.onFailure).not.toHaveBeenCalled();
    expect(needed.onFailure).toHaveBeenCalledWith(refused);
  });

  it("reports nothing after it stopped", async () => {
    const { stop, onFailure, onList } = sectionOf({ channels: () => Promise.reject(new Error()) });
    stop();
    await flush();
    expect(onFailure).not.toHaveBeenCalled();
    expect(onList).not.toHaveBeenCalled();
  });
});

describe("the channel forms", () => {
  it("edits: shows errors once tried, and keeps an untyped secret", async () => {
    const { api, mocks } = apiOf();
    const onDone = vi.fn();
    const form = createEditChannel({
      api,
      target: "user",
      channel: CHANNEL,
      connector: HOOK,
      onDone,
      onFailure: vi.fn(),
    });
    form.setValue("url", "");
    expect(form.snapshot().errors).toEqual({});
    form.submit();
    expect(form.snapshot().errors).toEqual({ url: "required" });
    form.setValue("url", "https://y.test");
    expect(form.snapshot().errors).toEqual({});
    form.setEnabled(false);
    form.setTitle(" Ops 2 ");
    form.submit();
    await flush();
    expect(mocks.updateChannel).toHaveBeenCalledWith("user", "c1", {
      title: "Ops 2",
      enabled: false,
      config: { url: "https://y.test" },
    });
    expect(onDone).toHaveBeenCalledWith(CHANNEL);
    expect(form.secrets.has("key")).toBe(true);
  });

  it("adds: another connector starts over, an added channel empties the form", async () => {
    const { api, mocks } = apiOf();
    const onAdded = vi.fn();
    const form = createAddChannel({
      api,
      target: "user",
      choices: [HOOK, MAIL],
      onAdded,
      onFailure: vi.fn(),
    });
    form.submit();
    expect(form.snapshot().errors).toEqual({ url: "required", key: "required" });
    form.chooseKind("mail");
    expect(form.snapshot()).toMatchObject({ connector: MAIL, fields: [], errors: {} });
    form.setTitle("Me");
    form.submit();
    await flush();
    expect(mocks.addChannel).toHaveBeenCalledWith("user", {
      kind: "mail",
      title: "Me",
      config: {},
    });
    expect(form.snapshot()).toMatchObject({ connector: MAIL, title: "", errors: {} });
    expect(onAdded).toHaveBeenCalledOnce();
  });
});

describe("the watched cards", () => {
  it("lists them by their title now, and stops one by the tool", async () => {
    const calls: unknown[] = [];
    const registry = {
      callTool: (name: string, args: unknown) => {
        calls.push([name, args]);
        return Promise.resolve({ content: [] });
      },
    } as unknown as CommandRegistry;
    let changed: (() => void) | undefined;
    let items: unknown[] = [];
    const { api } = apiOf({
      watches: {
        get: () => ({ items, loaded: true }),
        subscribe: (listener: () => void) => {
          changed = listener;
          return () => undefined;
        },
      },
    });
    const list = createWatchingController(shellOf(registry), api);
    list.start();
    expect(list.snapshot()).toEqual([]);
    items = [{ id: "w1", cardId: "a", subtree: false }];
    changed?.();
    expect(list.snapshot().map((row) => row.cardId)).toEqual(["a"]);
    await list.stopWatching("a");
    expect(calls).toEqual([["workspace.watch", { cardId: "a", watching: false }]]);
  });
});
