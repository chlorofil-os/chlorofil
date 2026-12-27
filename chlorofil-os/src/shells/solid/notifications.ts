/**
 * The Solid shell's Notifications settings (spec 05-shell §5, decision 126), for
 * `NotificationSettings.tsx` and its sections, as the Vue and React shells': the preferences
 * matrix, digest and quiet hours, push on this device (the permission prompt only on the button),
 * the channel lists of the user and of the workspace (each row with Edit, Send test and Remove; Add
 * from the backend's connectors by a generated form or OAuth) and the cards the user watches.
 * Everything is read when the sheet opens (the component mounts) and every request goes to the
 * adapter's notifications API; failures show in the sheet. The rules are
 * shell-common/notifications.ts's and core's.
 */
import { createMemo, createSignal, onCleanup } from "solid-js";
import { messageOf, ROOT_ID, type Role, selectRole } from "@/core";
import { channelsReturnUrl } from "@/core/browser/history";
import { pushEndpoint, pushSupported, subscribePush, unsubscribePush } from "@/core/browser/push";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import {
  ANY_KIND,
  type Channel,
  type Connector,
  DEFAULT_PREFERENCES,
  type NotificationPreferences,
  preferenceKinds,
  preferenceOf,
  withPreference,
} from "@/core/notifications";
import { callUi } from "@/shell-common/controller";
import {
  addableConnectors,
  channelConfig,
  channelEditErrors,
  channelEditFields,
  channelErrors,
  type ChannelField,
  channelFields,
  type ChannelFormValues,
  channelsRefused,
  channelValues,
  kindLabel,
  type PreferenceChannel,
  preferenceChannels,
  preferencesToSave,
  quietHoursDraft,
} from "@/shell-common/notifications";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { WATCH_TOOL, type WatchRow, watchRows } from "@/shell-common/watches";
import { useWorkspace } from "@/bindings/solid";
import { useTree } from "./dialogs";
import { accessorOf } from "./reactive";
import type { SolidShell } from "./shell";

/** Whether this browser has a push subscription: unknown until asked. */
export type PushState = "unknown" | "on" | "off" | "denied" | "unavailable";

/** Quiet hours as the inputs change them. */
export type QuietChange = Partial<NonNullable<NotificationPreferences["quietHours"]>>;

/** The browser's time zone, quiet hours' default. */
export const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The sheet's own state: status, failure, preferences and push. */
export interface NotificationSettingsState {
  /** The caller's role on root: undefined below L4 (no roles), null for none. */
  readonly rootRole: Role | null | undefined;
  status: string;
  readonly failure: string | null;
  readonly prefs: NotificationPreferences;
  readonly push: PushState;
  readonly connectors: readonly Connector[];
  readonly columns: PreferenceChannel[];
  readonly kinds: string[];
  /** A matrix row's label. */
  readonly kindText: (kind: string) => string;
  readonly checked: (kind: string, channel: string) => boolean;
  readonly setChecked: (kind: string, channel: string, on: boolean) => void;
  readonly setDigest: (digest: NotificationPreferences["digest"]) => void;
  readonly setQuiet: (change: QuietChange) => void;
  readonly savePrefs: () => void;
  readonly enablePush: () => void;
  readonly disablePush: () => void;
  /** The user's channels, the matrix's last columns. */
  readonly setChannels: (channels: readonly Channel[]) => void;
  readonly fail: (error: unknown) => void;
}

/** The sheet over `api`; `seenKinds` (the inbox's) add matrix rows. */
export function useNotificationSettings(
  shell: SolidShell,
  api: NotificationsApi,
  seenKinds: () => readonly string[],
): NotificationSettingsState {
  const { store, config } = shell.context;
  const { strings } = config;
  const rootRole = useWorkspace(store, (state) => selectRole(state, ROOT_ID));
  const [channels, setChannels] = createSignal<readonly Channel[]>([]);
  const [prefs, setPrefs] = createSignal<NotificationPreferences>(DEFAULT_PREFERENCES);
  const [status, setStatus] = createSignal("");
  const [failure, setFailure] = createSignal<string | null>(null);
  const [push, setPush] = createSignal<PushState>("unknown");
  const connectors = api.connectors();
  const vapid = api.vapidPublicKey();
  let live = true;
  onCleanup(() => {
    live = false;
  });
  const fail = (error: unknown) => {
    if (live) setFailure(fill(strings.settingsFailed, { message: messageOf(error) }));
  };

  void api.watches.refresh();
  api.preferences().then((loaded) => {
    if (live) setPrefs(loaded);
  }, fail);
  if (!vapid || !pushSupported()) setPush("unavailable");
  else
    void pushEndpoint().then((endpoint) => {
      if (live) setPush(endpoint ? "on" : "off");
    });
  const columns = createMemo(() => preferenceChannels(strings, connectors, channels()));
  const kinds = createMemo(() => preferenceKinds(prefs(), seenKinds()));

  return {
    get rootRole() {
      return rootRole();
    },
    get status() {
      return status();
    },
    set status(next) {
      setStatus(next);
    },
    get failure() {
      return failure();
    },
    get prefs() {
      return prefs();
    },
    get push() {
      return push();
    },
    connectors,
    get columns() {
      return columns();
    },
    get kinds() {
      return kinds();
    },
    kindText: (kind) =>
      kind === ANY_KIND ? (strings.notificationKinds[ANY_KIND] ?? kind) : kindLabel(strings, kind),
    checked: (kind, channel) => preferenceOf(prefs(), kind, channel) === "on",
    setChecked: (kind, channel, on) => {
      setPrefs((now) => withPreference(now, kind, channel, on ? "on" : "off"));
    },
    setDigest: (digest) => {
      setPrefs((now) => ({ ...now, digest }));
    },
    setQuiet: (change) => {
      setPrefs((now) => quietHoursDraft(now, change, browserZone()));
    },
    savePrefs: () =>
      void api.setPreferences(preferencesToSave(prefs(), browserZone())).then((saved) => {
        if (!live) return;
        setPrefs(saved);
        setStatus(strings.preferencesSaved);
      }, fail),
    enablePush: () => {
      if (!vapid) return;
      void (async () => {
        try {
          const outcome = await subscribePush(vapid);
          if (outcome.state !== "subscribed") {
            setPush(outcome.state);
            return;
          }
          await api.addPushSubscription(outcome.subscription);
          setPush("on");
          setStatus(strings.pushOn);
        } catch (error) {
          fail(error);
        }
      })();
    },
    disablePush: () =>
      void (async () => {
        try {
          const endpoint = await unsubscribePush();
          if (endpoint) await api.removePushSubscription(endpoint);
          setPush("off");
        } catch (error) {
          fail(error);
        }
      })(),
    setChannels: (list) => {
      setChannels(list);
    },
    fail,
  };
}

/** What a channel section is given. */
export interface ChannelSectionOptions {
  readonly api: NotificationsApi;
  readonly strings: ShellStrings;
  readonly target: ChannelTarget;
  readonly connectors: readonly Connector[];
  /** A list refused for access (403, 404, 501) hides the section instead of failing. */
  readonly optional: boolean;
  readonly onList?: ((channels: readonly Channel[]) => void) | undefined;
  readonly onStatus: (status: string) => void;
  readonly onFailure: (error: unknown) => void;
}

/** One list of channels of a target. */
export interface ChannelSectionState {
  readonly channels: readonly Channel[];
  readonly hidden: boolean;
  editing: string | null;
  /** Connectors a channel of the target can be added from. */
  readonly choices: readonly Connector[];
  readonly reload: () => void;
  readonly test: (channel: Channel) => void;
  readonly remove: (channel: Channel) => void;
  /** The connector of a listed channel. */
  readonly connectorOf: (channel: Channel) => Connector | undefined;
  /** An edit closed: saved (the list read again) or cancelled (null). */
  readonly edited: (saved: Channel | null) => void;
}

/** The channels of `options.target`, read once now. */
export function useChannelSection(options: ChannelSectionOptions): ChannelSectionState {
  const { api, target, connectors, strings, onStatus, onFailure } = options;
  const [channels, setChannels] = createSignal<readonly Channel[]>([]);
  const [hidden, setHidden] = createSignal(false);
  const [editing, setEditing] = createSignal<string | null>(null);
  let live = true;
  onCleanup(() => {
    live = false;
  });
  const reload = () =>
    void api.channels(target).then(
      (list) => {
        if (!live) return;
        setChannels(list);
        options.onList?.(list);
      },
      (error: unknown) => {
        if (!live) return;
        if (options.optional && channelsRefused(error)) setHidden(true);
        else onFailure(error);
      },
    );
  reload();
  return {
    get channels() {
      return channels();
    },
    get hidden() {
      return hidden();
    },
    get editing() {
      return editing();
    },
    set editing(next) {
      setEditing(next);
    },
    choices: addableConnectors(connectors, target),
    reload,
    test: (channel) =>
      void api
        .testChannel(target, channel.id)
        .then(() => onStatus(fill(strings.testSent, { title: channel.title })), onFailure),
    remove: (channel) => void api.removeChannel(target, channel.id).then(reload, onFailure),
    connectorOf: (channel) => connectors.find((c) => c.kind === channel.kind),
    edited: (saved) => {
      setEditing(null);
      if (!saved) return;
      onStatus(fill(strings.channelSaved, { title: saved.title }));
      reload();
    },
  };
}

/** A generated channel form: its values, errors (shown once tried) and field updates. */
export interface ChannelFormState {
  readonly fields: ChannelField[];
  readonly values: ChannelFormValues;
  title: string;
  readonly tried: boolean;
  readonly errors: Readonly<Record<string, "required" | "invalid">>;
  readonly setValue: (name: string, value: string | boolean) => void;
}

/** A listed channel's edit form. */
export interface EditChannelState extends ChannelFormState {
  enabled: boolean;
  /** The secret fields, shown empty (`secretKept`), sent only when typed. */
  readonly secrets: ReadonlySet<string>;
  readonly submit: () => void;
}

/**
 * The edit form of `channel`: its title, on / off and, for a `form` connector, its config filled
 * from the listed config (secrets empty, kept unless typed). Save sends the patch (validated
 * first) and reports the saved channel to `onDone`.
 */
export function useEditChannel(
  api: NotificationsApi,
  target: ChannelTarget,
  channel: Channel,
  connector: Connector | undefined,
  onDone: (saved: Channel | null) => void,
  onFailure: (error: unknown) => void,
): EditChannelState {
  const form = connector?.connect === "form" ? connector : undefined;
  const fields = form ? channelEditFields(form) : [];
  const [values, setValues] = createSignal<ChannelFormValues>(
    channelValues(fields, channel.config),
  );
  const [title, setTitle] = createSignal(channel.title);
  const [enabled, setEnabled] = createSignal(channel.enabled);
  const [tried, setTried] = createSignal(false);
  const errors = createMemo(() => (form ? channelEditErrors(form, fields, values()) : {}));
  return {
    fields,
    get values() {
      return values();
    },
    get title() {
      return title();
    },
    set title(next) {
      setTitle(next);
    },
    get tried() {
      return tried();
    },
    get errors() {
      return errors();
    },
    get enabled() {
      return enabled();
    },
    set enabled(next) {
      setEnabled(next);
    },
    secrets: new Set(form?.secretFields ?? []),
    setValue: (name, value) => {
      setValues((now) => ({ ...now, [name]: value }));
    },
    submit: () => {
      setTried(true);
      if (Object.keys(errors()).length > 0) return;
      const name = title().trim();
      void api
        .updateChannel(target, channel.id, {
          ...(name ? { title: name } : {}),
          enabled: enabled(),
          ...(form ? { config: channelConfig(fields, values()) } : {}),
        })
        .then(onDone, onFailure);
    },
  };
}

/** The Add channel form. */
export interface AddChannelState extends ChannelFormState {
  readonly connector: Connector | undefined;
  readonly chooseKind: (kind: string) => void;
  readonly submit: () => void;
  /** An OAuth connector: leaves for the backend's flow, back at `#/settings/channels`. */
  readonly connect: () => void;
}

/** Adds a channel of `target` from one of `choices`. */
export function useAddChannel(
  api: NotificationsApi,
  target: ChannelTarget,
  choices: readonly Connector[],
  onAdded: () => void,
  onFailure: (error: unknown) => void,
): AddChannelState {
  const [kind, setKind] = createSignal(choices[0]?.kind ?? "");
  const connector = createMemo(() => choices.find((c) => c.kind === kind()) ?? choices[0]);
  const fields = createMemo(() => {
    const chosen = connector();
    return chosen ? channelFields(chosen) : [];
  });
  const [values, setValues] = createSignal<ChannelFormValues>({});
  const [title, setTitle] = createSignal("");
  const [tried, setTried] = createSignal(false);
  const errors = createMemo(() => {
    const chosen = connector();
    return chosen ? channelErrors(chosen, fields(), values()) : {};
  });
  return {
    get connector() {
      return connector();
    },
    get fields() {
      return fields();
    },
    get values() {
      return values();
    },
    get title() {
      return title();
    },
    set title(next) {
      setTitle(next);
    },
    get tried() {
      return tried();
    },
    get errors() {
      return errors();
    },
    setValue: (name, value) => {
      setValues((now) => ({ ...now, [name]: value }));
    },
    chooseKind: (next) => {
      setKind(next);
      setValues({});
      setTried(false);
    },
    submit: () => {
      const chosen = connector();
      setTried(true);
      if (!chosen || Object.keys(errors()).length > 0) return;
      const name = title().trim();
      void api
        .addChannel(target, {
          kind: chosen.kind,
          ...(name ? { title: name } : {}),
          config: channelConfig(fields(), values()),
        })
        .then(() => {
          setValues({});
          setTitle("");
          setTried(false);
          onAdded();
        }, onFailure);
    },
    connect: () => {
      const chosen = connector();
      if (!chosen) return;
      void api.connect(target, chosen.kind, channelsReturnUrl()).then((url) => {
        location.assign(url);
      }, onFailure);
    },
  };
}

/** The "Watching" list: its rows and Stop watching. */
export interface WatchingState {
  readonly rows: WatchRow[];
  /** Stops watching `cardId`, then focuses `heading` (the row is gone). */
  readonly stop: (cardId: string, heading: HTMLElement | null | undefined) => void;
}

/** The cards the user watches over `api`, re-read on every change of the watches and the tree. */
export function useWatching(shell: SolidShell, api: NotificationsApi): WatchingState {
  const { context } = shell;
  const tree = useTree(shell);
  const watches = accessorOf(
    () => api.watches.get(),
    (changed) =>
      api.watches.subscribe(() => {
        changed();
      }),
  );
  const rows = createMemo(() => watchRows(watches(), tree(), context.config.strings));
  return {
    get rows() {
      return rows();
    },
    stop: (cardId, heading) =>
      void callUi(context, WATCH_TOOL, { cardId, watching: false }).then(() => heading?.focus()),
  };
}
