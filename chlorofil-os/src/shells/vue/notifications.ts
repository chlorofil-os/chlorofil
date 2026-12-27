/**
 * The Vue shell's Notifications settings (spec 05-shell §5, decision 126), for
 * `NotificationSettings.vue` and its sections, as the React shell's: the preferences matrix,
 * digest and quiet hours, push on this device (the permission prompt only on the button), the
 * channel lists of the user and of the workspace (each row with Edit, Send test and Remove; Add
 * from the backend's connectors by a generated form or OAuth) and the cards the user watches.
 * Everything is read when the sheet opens (the component mounts) and every request goes to the
 * adapter's notifications API; failures show in the sheet. The rules are
 * shell-common/notifications.ts's and core's.
 */
import { computed, type ComputedRef, onScopeDispose, type Ref, ref, shallowRef } from "vue";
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
import { useWorkspace } from "@/bindings/vue";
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
import { useTree } from "./dialogs";
import type { VueShell } from "./shell";

/** Whether this browser has a push subscription: unknown until asked. */
export type PushState = "unknown" | "on" | "off" | "denied" | "unavailable";

/** Quiet hours as the inputs change them. */
export type QuietChange = Partial<NonNullable<NotificationPreferences["quietHours"]>>;

/** The browser's time zone, quiet hours' default. */
export const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The sheet's own state: status, failure, preferences and push. */
export interface NotificationSettingsState {
  /** The caller's role on root: undefined below L4 (no roles), null for none. */
  readonly rootRole: Readonly<Ref<Role | null | undefined>>;
  readonly status: Ref<string>;
  readonly failure: Readonly<Ref<string | null>>;
  readonly prefs: Readonly<Ref<NotificationPreferences>>;
  readonly push: Readonly<Ref<PushState>>;
  readonly connectors: readonly Connector[];
  readonly columns: ComputedRef<PreferenceChannel[]>;
  readonly kinds: ComputedRef<string[]>;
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
  shell: VueShell,
  api: NotificationsApi,
  seenKinds: () => readonly string[],
): NotificationSettingsState {
  const { store, config } = shell.context;
  const { strings } = config;
  const rootRole = useWorkspace(store, (state) => selectRole(state, ROOT_ID));
  const channels = shallowRef<readonly Channel[]>([]);
  const prefs = shallowRef<NotificationPreferences>(DEFAULT_PREFERENCES);
  const status = ref("");
  const failure = ref<string | null>(null);
  const push = ref<PushState>("unknown");
  const connectors = api.connectors();
  const vapid = api.vapidPublicKey();
  let live = true;
  onScopeDispose(() => {
    live = false;
  });
  const fail = (error: unknown) => {
    if (live) failure.value = fill(strings.settingsFailed, { message: messageOf(error) });
  };

  void api.watches.refresh();
  api.preferences().then((loaded) => {
    if (live) prefs.value = loaded;
  }, fail);
  if (!vapid || !pushSupported()) push.value = "unavailable";
  else
    void pushEndpoint().then((endpoint) => {
      if (live) push.value = endpoint ? "on" : "off";
    });

  return {
    rootRole,
    status,
    failure,
    prefs,
    push,
    connectors,
    columns: computed(() => preferenceChannels(strings, connectors, channels.value)),
    kinds: computed(() => preferenceKinds(prefs.value, seenKinds())),
    kindText: (kind) =>
      kind === ANY_KIND ? (strings.notificationKinds[ANY_KIND] ?? kind) : kindLabel(strings, kind),
    checked: (kind, channel) => preferenceOf(prefs.value, kind, channel) === "on",
    setChecked: (kind, channel, on) => {
      prefs.value = withPreference(prefs.value, kind, channel, on ? "on" : "off");
    },
    setDigest: (digest) => {
      prefs.value = { ...prefs.value, digest };
    },
    setQuiet: (change) => {
      prefs.value = quietHoursDraft(prefs.value, change, browserZone());
    },
    savePrefs: () =>
      void api.setPreferences(preferencesToSave(prefs.value, browserZone())).then((saved) => {
        if (!live) return;
        prefs.value = saved;
        status.value = strings.preferencesSaved;
      }, fail),
    enablePush: () => {
      if (!vapid) return;
      void (async () => {
        try {
          const outcome = await subscribePush(vapid);
          if (outcome.state !== "subscribed") {
            push.value = outcome.state;
            return;
          }
          await api.addPushSubscription(outcome.subscription);
          push.value = "on";
          status.value = strings.pushOn;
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
          push.value = "off";
        } catch (error) {
          fail(error);
        }
      })(),
    setChannels: (list) => {
      channels.value = list;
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
  readonly channels: Readonly<Ref<readonly Channel[]>>;
  readonly hidden: Readonly<Ref<boolean>>;
  readonly editing: Ref<string | null>;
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
  const channels = shallowRef<readonly Channel[]>([]);
  const hidden = ref(false);
  const editing = ref<string | null>(null);
  let live = true;
  onScopeDispose(() => {
    live = false;
  });
  const reload = () =>
    void api.channels(target).then(
      (list) => {
        if (!live) return;
        channels.value = list;
        options.onList?.(list);
      },
      (error: unknown) => {
        if (!live) return;
        if (options.optional && channelsRefused(error)) hidden.value = true;
        else onFailure(error);
      },
    );
  reload();
  return {
    channels,
    hidden,
    editing,
    choices: addableConnectors(connectors, target),
    reload,
    test: (channel) =>
      void api
        .testChannel(target, channel.id)
        .then(() => onStatus(fill(strings.testSent, { title: channel.title })), onFailure),
    remove: (channel) => void api.removeChannel(target, channel.id).then(reload, onFailure),
    connectorOf: (channel) => connectors.find((c) => c.kind === channel.kind),
    edited: (saved) => {
      editing.value = null;
      if (!saved) return;
      onStatus(fill(strings.channelSaved, { title: saved.title }));
      reload();
    },
  };
}

/** A generated channel form: its values, errors (shown once tried) and field updates. */
export interface ChannelFormState {
  readonly fields: ComputedRef<ChannelField[]>;
  readonly values: Ref<ChannelFormValues>;
  readonly title: Ref<string>;
  readonly tried: Ref<boolean>;
  readonly errors: ComputedRef<Readonly<Record<string, "required" | "invalid">>>;
  readonly setValue: (name: string, value: string | boolean) => void;
}

/** A listed channel's edit form. */
export interface EditChannelState extends ChannelFormState {
  readonly enabled: Ref<boolean>;
  /** The secret fields, shown empty (`secretKept`), sent only when typed. */
  readonly secrets: ReadonlySet<string>;
  readonly submit: () => void;
}

/**
 * The edit form of `channel`: its title, on / off and, for a `form` connector, its config filled
 * from the listed config (secrets empty, kept unless typed). Save sends the patch (validated first)
 * and reports the saved channel to `onDone`.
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
  const fields = computed(() => (form ? channelEditFields(form) : []));
  const values = ref<ChannelFormValues>(channelValues(fields.value, channel.config));
  const title = ref(channel.title);
  const enabled = ref(channel.enabled);
  const tried = ref(false);
  const errors = computed(() => (form ? channelEditErrors(form, fields.value, values.value) : {}));
  return {
    fields,
    values,
    title,
    tried,
    errors,
    enabled,
    secrets: new Set(form?.secretFields ?? []),
    setValue: (name, value) => {
      values.value = { ...values.value, [name]: value };
    },
    submit: () => {
      tried.value = true;
      if (Object.keys(errors.value).length > 0) return;
      const name = title.value.trim();
      void api
        .updateChannel(target, channel.id, {
          ...(name ? { title: name } : {}),
          enabled: enabled.value,
          ...(form ? { config: channelConfig(fields.value, values.value) } : {}),
        })
        .then(onDone, onFailure);
    },
  };
}

/** The Add channel form. */
export interface AddChannelState extends ChannelFormState {
  readonly connector: ComputedRef<Connector | undefined>;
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
  const kind = ref(choices[0]?.kind ?? "");
  const connector = computed(() => choices.find((c) => c.kind === kind.value) ?? choices[0]);
  const fields = computed(() => (connector.value ? channelFields(connector.value) : []));
  const values = ref<ChannelFormValues>({});
  const title = ref("");
  const tried = ref(false);
  const errors = computed(() =>
    connector.value ? channelErrors(connector.value, fields.value, values.value) : {},
  );
  return {
    connector,
    fields,
    values,
    title,
    tried,
    errors,
    setValue: (name, value) => {
      values.value = { ...values.value, [name]: value };
    },
    chooseKind: (next) => {
      kind.value = next;
      values.value = {};
      tried.value = false;
    },
    submit: () => {
      const chosen = connector.value;
      tried.value = true;
      if (!chosen || Object.keys(errors.value).length > 0) return;
      const name = title.value.trim();
      void api
        .addChannel(target, {
          kind: chosen.kind,
          ...(name ? { title: name } : {}),
          config: channelConfig(fields.value, values.value),
        })
        .then(() => {
          values.value = {};
          title.value = "";
          tried.value = false;
          onAdded();
        }, onFailure);
    },
    connect: () => {
      const chosen = connector.value;
      if (!chosen) return;
      void api.connect(target, chosen.kind, channelsReturnUrl()).then((url) => {
        location.assign(url);
      }, onFailure);
    },
  };
}

/** The "Watching" list: its rows and Stop watching. */
export interface WatchingState {
  readonly rows: ComputedRef<WatchRow[]>;
  /** Stops watching `cardId`, then focuses `heading` (the row is gone). */
  readonly stop: (cardId: string, heading: HTMLElement | null) => void;
}

/** The cards the user watches over `api`, re-read on every change of the watches and the tree. */
export function useWatching(shell: VueShell, api: NotificationsApi): WatchingState {
  const { context } = shell;
  const tree = useTree(shell);
  const watches = shallowRef(api.watches.get());
  onScopeDispose(
    api.watches.subscribe(() => {
      watches.value = api.watches.get();
    }),
  );
  return {
    rows: computed(() => watchRows(watches.value, tree.value, context.config.strings)),
    stop: (cardId, heading) =>
      void callUi(context, WATCH_TOOL, { cardId, watching: false }).then(() => heading?.focus()),
  };
}
