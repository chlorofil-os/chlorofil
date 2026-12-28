/**
 * The Notifications settings sheet (spec 05-shell §5, decision 126) over the adapter's
 * notifications API: the preferences with digest and quiet hours, push on this device and the
 * status and failure lines, read on start; and the list of the cards the user watches. Its channel
 * lists are channelsController.ts's.
 */
import { messageOf, ROOT_ID, type Role, selectRole } from "@/core";
import { subscribePush, unsubscribePush } from "@/core/browser/push";
import type { NotificationsApi } from "@/core/browser/services";
import {
  type Channel,
  type Connector,
  DEFAULT_PREFERENCES,
  type NotificationPreferences,
  withPreference,
} from "@/core/notifications";
import { callUi, type Controller, createController, follow, type ShellContext } from "./controller";
import {
  type PreferenceChannel,
  preferenceChannels,
  preferencesToSave,
  quietHoursDraft,
  readPushState,
} from "./notifications";
import { fill } from "./strings";
import { WATCH_TOOL, type WatchRow, watchRows } from "./watches";

/** The digest's choices, in order. */
export const DIGESTS = ["instant", "hourly", "daily"] as const;

/** Quiet hours as the inputs change them. */
export type QuietChange = Partial<NonNullable<NotificationPreferences["quietHours"]>>;

export interface NotificationSettingsSnapshot {
  /** The caller's role on root: undefined below L4 (no roles), null for none. */
  readonly rootRole: Role | null | undefined;
  readonly status: string;
  readonly failure: string | null;
  /** The preferences as the inputs show them, saved by `savePrefs`. */
  readonly prefs: NotificationPreferences;
  /** The matrix's columns; the same array until the user's channels change. */
  readonly columns: readonly PreferenceChannel[];
  /** Whether this browser gets push: unknown until asked. */
  readonly push: "unknown" | "on" | "off" | "denied" | "unavailable";
}

export interface NotificationSettingsController extends Controller<NotificationSettingsSnapshot> {
  readonly connectors: readonly Connector[];
  /** The browser's time zone, quiet hours' default. */
  readonly zone: string;
  readonly setPreference: (kind: string, channel: string, on: boolean) => void;
  /** Sets the digest to one of `DIGESTS`. */
  readonly setDigest: (digest: string) => void;
  readonly setQuiet: (change: QuietChange) => void;
  readonly savePrefs: () => void;
  /** Asks the browser's permission: only from the user's press. */
  readonly enablePush: () => void;
  readonly disablePush: () => void;
  /** The user's channels, the matrix's last columns. */
  readonly setChannels: (channels: readonly Channel[]) => void;
  readonly setStatus: (status: string) => void;
  readonly fail: (error: unknown) => void;
}

export function createNotificationSettingsController(
  shell: Pick<ShellContext, "store" | "config">,
  api: NotificationsApi,
): NotificationSettingsController {
  const { store, config } = shell;
  const { strings } = config;
  const connectors = api.connectors();
  const vapid = api.vapidPublicKey();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { controller, state } = createController<NotificationSettingsSnapshot>(
    {
      rootRole: selectRole(store.getState(), ROOT_ID),
      status: "",
      failure: null,
      prefs: DEFAULT_PREFERENCES,
      columns: preferenceChannels(strings, connectors, []),
      push: "unknown",
    },
    () => {
      void api.watches.refresh();
      api.preferences().then((prefs) => patch({ prefs }), fail);
      void readPushState(vapid, (push) => patch({ push }), fail);
      return follow(
        store,
        (now) => selectRole(now, ROOT_ID),
        (rootRole) => {
          if (rootRole !== state.get().rootRole) patch({ rootRole });
        },
      );
    },
  );
  const patch = (next: Partial<NotificationSettingsSnapshot>) =>
    state.update((now) => ({ ...now, ...next }));
  const fail = (error: unknown) =>
    patch({ failure: fill(strings.settingsFailed, { message: messageOf(error) }) });
  const enable = async (key: string) => {
    const outcome = await subscribePush(key);
    if (outcome.state !== "subscribed") {
      patch({ push: outcome.state });
      return;
    }
    await api.addPushSubscription(outcome.subscription);
    patch({ push: "on", status: strings.pushOn });
  };
  const disable = async () => {
    const endpoint = await unsubscribePush();
    if (endpoint) await api.removePushSubscription(endpoint);
    patch({ push: "off" });
  };

  return {
    ...controller,
    connectors,
    zone,
    setPreference: (kind, channel, on) =>
      patch({ prefs: withPreference(state.get().prefs, kind, channel, on ? "on" : "off") }),
    setDigest: (value) => {
      const digest = DIGESTS.find((d) => d === value);
      if (digest) patch({ prefs: { ...state.get().prefs, digest } });
    },
    setQuiet: (change) => patch({ prefs: quietHoursDraft(state.get().prefs, change, zone) }),
    savePrefs: () =>
      void api
        .setPreferences(preferencesToSave(state.get().prefs, zone))
        .then((prefs) => patch({ prefs, status: strings.preferencesSaved }), fail),
    enablePush: () => {
      if (vapid) void enable(vapid).catch(fail);
    },
    disablePush: () => void disable().catch(fail),
    setChannels: (channels) =>
      patch({ columns: preferenceChannels(strings, connectors, channels) }),
    setStatus: (status) => patch({ status }),
    fail,
  };
}

/** The "Watching" list: its rows. */
export interface WatchingController extends Controller<readonly WatchRow[]> {
  /** Resolves once the card is no longer watched: its row is gone, so a shell moves focus. */
  readonly stopWatching: (cardId: string) => Promise<unknown>;
}

/** The cards the user watches, read again when the watches or the tree change. */
export function createWatchingController(
  shell: Pick<ShellContext, "store" | "registry" | "config">,
  { watches }: Pick<NotificationsApi, "watches">,
): WatchingController {
  const { store, config } = shell;
  let shown: readonly unknown[] = [];
  const read = () => {
    const now = [watches.get(), store.getState().tree] as const;
    if (now[0] === shown[0] && now[1] === shown[1]) return state.get();
    shown = now;
    return watchRows(...now, config.strings);
  };
  const { controller, state } = createController<readonly WatchRow[]>([], () => {
    const update = () => state.set(read());
    return [follow(store, (now) => now.tree, update), watches.subscribe(update)];
  });
  state.set(read());
  return {
    ...controller,
    stopWatching: (cardId) => callUi(shell, WATCH_TOOL, { cardId, watching: false }),
  };
}
