/**
 * The notification UI's rules for every shell, framework-free: the inbox model
 * (a store over core's `inboxReducer`, fed by the per-user stream and `GET /me/notifications`),
 * server notifications into the toast stack (`ui.notify` with `source: "server"`), the channel
 * form generated from a connector's `configSchema` (spec 07-commands §10 subset), its validation
 * and the edit form of a listed channel, and the preferences matrix's columns, the connectors a
 * channel can be added from, a channel list refused for access and the quiet hours a change leaves.
 * The shells render them: the inbox panel behind the bell, the Notifications settings dialog.
 */
import {
  type CommandRegistry,
  createStore,
  type JsonObject,
  type JsonSchema,
  type JsonValue,
  type WorkspaceStore,
  selectNode,
  validate,
} from "@/core";
import { pushEndpoint, pushSupported } from "@/core/browser/push";
import type { ChannelTarget, NotificationsApi, UserEvent } from "@/core/browser/services";
import {
  type Channel,
  type Connector,
  EMPTY_INBOX,
  IN_APP_CHANNEL,
  type InboxState,
  inboxReducer,
  type NotificationPreferences,
  type ServerNotification,
  WEB_PUSH_CHANNEL,
} from "@/core/notifications";
import { ProblemError } from "@/core/sync/problem";
import type { ShellStrings } from "./strings";

/** The inbox as a shell reads it. */
export interface InboxModel {
  readonly get: () => InboxState;
  /** Called after every change; returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Reads the first page again. */
  readonly refresh: () => Promise<void>;
  /** Reads the next (older) page. */
  readonly more: () => Promise<void>;
  readonly markRead: (ids: readonly string[]) => Promise<void>;
  readonly markAllRead: () => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  /** Follows the user's stream (and reads the first page on each `resync`); returns the stop. */
  readonly connect: () => () => void;
}

/**
 * The inbox of `api`'s user. While `connect`ed: the first page once the stream opens (and again
 * when a reconnect could not be replayed, `resync`), then the stream's `notification.created` /
 * `.read` / `.deleted`, missed ones replayed on a resumed reconnect; `onCreated` hears each new
 * one. Requests that fail leave the state as it was (warned).
 */
export function createInbox(
  api: NotificationsApi,
  onCreated: (notification: ServerNotification) => void,
): InboxModel {
  const store = createStore(inboxReducer, EMPTY_INBOX);
  const warn = (error: unknown) => console.warn("ChloroFilOS: inbox request failed.", error);
  const refresh = async () => {
    const page = await api.inbox().catch(warn);
    if (page) store.dispatch({ type: "page", ...page });
  };
  const onEvent = (event: UserEvent) => {
    switch (event.type) {
      case "resync":
        void refresh();
        return;
      case "notification.created":
        store.dispatch({ type: "created", notification: event.data });
        onCreated(event.data);
        return;
      case "notification.read":
        store.dispatch({ type: "read", ids: event.data.ids, readAt: event.data.readAt });
        return;
      case "notification.deleted":
        store.dispatch({ type: "deleted", id: event.data.id });
    }
  };
  return {
    get: store.getState,
    subscribe: (listener) => store.subscribe(() => listener()),
    refresh,
    async more() {
      const { next } = store.getState();
      if (!next) return;
      const page = await api.inbox({ cursor: next }).catch(warn);
      if (page) store.dispatch({ type: "page", ...page, more: true });
    },
    async markRead(ids) {
      if (ids.length === 0) return;
      const changed = await api.markRead({ ids }).catch(warn);
      if (changed) store.dispatch({ type: "read", ids: changed, readAt: new Date().toISOString() });
    },
    async markAllRead() {
      const changed = await api.markRead({ before: new Date().toISOString() }).catch(warn);
      if (changed) await refresh();
    },
    async remove(id) {
      const removed = await api.remove(id).then(
        () => true,
        (error: unknown) => {
          warn(error);
          return false;
        },
      );
      if (removed) store.dispatch({ type: "deleted", id });
    },
    connect: () => api.onEvent(onEvent),
  };
}

/**
 * A server notification as a toast (spec 05-shell §5): `ui.notify` with `source: "server"`, its
 * card only when it is of this workspace and here, its action run as an external caller. The
 * `sync.*` kinds are skipped: the sync layer already shows them as its own toasts (spec
 * 06-persistence-sync §7).
 */
export function postServerNotice(
  registry: CommandRegistry,
  store: WorkspaceStore,
  workspaceId: string | undefined,
  notification: ServerNotification,
): void {
  if (notification.kind.startsWith("sync.")) return;
  const { cardId, action } = notification;
  const here =
    cardId !== undefined &&
    notification.workspaceId === workspaceId &&
    !!selectNode(store.getState().tree, cardId);
  const args: JsonObject = {
    level: notification.level,
    text: notification.text,
    source: "server",
    ...(here ? { cardId } : {}),
    ...(action
      ? {
          action: {
            label: action.label,
            tool: action.tool,
            ...(action.args ? { args: action.args as JsonObject } : {}),
          },
        }
      : {}),
  };
  queueMicrotask(() => {
    registry.callTool("ui.notify", args, "ui").catch(() => undefined);
  });
}

/** The shell's wording of a notification kind: the backend's own kinds, else the kind itself. */
export function kindLabel(strings: ShellStrings, kind: string): string {
  return strings.notificationKinds[kind] ?? kind;
}

/** One input of a channel form, from a `configSchema` property. */
export interface ChannelField {
  readonly name: string;
  readonly label: string;
  readonly description?: string;
  readonly input: "text" | "email" | "url" | "password" | "number" | "checkbox" | "select";
  readonly required: boolean;
  /** `select` only. */
  readonly options?: readonly string[];
  /** `number`: integers only. */
  readonly integer?: boolean;
}

/**
 * The form of `connector` (spec 07-commands §10 subset): one field per `configSchema` property,
 * labelled by its `title` (else its name), `secretFields` as passwords, `enum` as a select,
 * booleans as checkboxes, numbers as number inputs, `format` email / uri as such. A connector
 * without a schema has no fields.
 */
export function channelFields(connector: Connector): ChannelField[] {
  const schema = connector.configSchema as JsonSchema | undefined;
  const required = new Set(schema?.required ?? []);
  const secrets = new Set(connector.secretFields ?? []);
  return Object.entries(schema?.properties ?? {}).map(([name, prop]): ChannelField => {
    const types = prop.type === undefined ? [] : [prop.type].flat();
    const base = {
      name,
      label: prop.title ?? name,
      ...(prop.description ? { description: prop.description } : {}),
      required: required.has(name),
    };
    if (prop.enum) return { ...base, input: "select", options: prop.enum.map(String) };
    if (types.includes("boolean")) return { ...base, input: "checkbox" };
    if (types.includes("integer") || types.includes("number")) {
      return { ...base, input: "number", integer: !types.includes("number") };
    }
    if (secrets.has(name)) return { ...base, input: "password" };
    if (prop.format === "email") return { ...base, input: "email" };
    if (prop.format === "uri") return { ...base, input: "url" };
    return { ...base, input: "text" };
  });
}

/** What the form's inputs hold: text per field, checked for checkboxes. */
export type ChannelFormValues = Readonly<Record<string, string | boolean>>;

/**
 * The edit form of a channel of `connector`: its form fields, the `secretFields` optional (the
 * backend never lists them; left empty they keep their value, `ChannelPatch`).
 */
export function channelEditFields(connector: Connector): ChannelField[] {
  const secrets = new Set(connector.secretFields ?? []);
  return channelFields(connector).map((field) =>
    secrets.has(field.name) ? { ...field, required: false } : field,
  );
}

/** The form values of a listed channel's `config`: text per field, booleans for checkboxes. */
export function channelValues(
  fields: readonly ChannelField[],
  config: Readonly<Record<string, unknown>>,
): ChannelFormValues {
  const out: Record<string, string | boolean> = {};
  for (const field of fields) {
    const value = config[field.name];
    if (field.input === "checkbox") out[field.name] = value === true;
    else if (typeof value === "string" || typeof value === "number")
      out[field.name] = String(value);
  }
  return out;
}

/** The edit form's errors: `channelErrors` without those of an empty secret field (kept). */
export function channelEditErrors(
  connector: Connector,
  fields: readonly ChannelField[],
  values: ChannelFormValues,
): Readonly<Record<string, "required" | "invalid">> {
  const secrets = new Set(connector.secretFields ?? []);
  return Object.fromEntries(
    Object.entries(channelErrors(connector, fields, values)).filter(
      ([name]) => !(secrets.has(name) && (values[name] ?? "") === ""),
    ),
  );
}

/** The config the form describes: empty optional fields left out, numbers parsed. */
export function channelConfig(
  fields: readonly ChannelField[],
  values: ChannelFormValues,
): JsonObject {
  const out: Record<string, JsonValue> = {};
  for (const field of fields) {
    const raw = values[field.name];
    if (field.input === "checkbox") {
      if (raw === true || field.required) out[field.name] = raw === true;
      continue;
    }
    const text = typeof raw === "string" ? raw : "";
    if (text === "" && !field.required) continue;
    if (field.input === "number" && text.trim() !== "" && Number.isFinite(Number(text))) {
      out[field.name] = Number(text);
    } else {
      out[field.name] = text;
    }
  }
  return out;
}

/**
 * The form's errors by field (validated against `configSchema` with core's validator, spec
 * 07-commands §10): `required` when a required field is empty, else `invalid`. Empty = valid.
 */
export function channelErrors(
  connector: Connector,
  fields: readonly ChannelField[],
  values: ChannelFormValues,
): Readonly<Record<string, "required" | "invalid">> {
  const out: Record<string, "required" | "invalid"> = {};
  for (const field of fields) {
    const raw = values[field.name];
    if (field.required && field.input !== "checkbox" && (raw === undefined || raw === "")) {
      out[field.name] = "required";
    }
  }
  const schema = connector.configSchema as JsonSchema | undefined;
  if (!schema) return out;
  for (const error of validate(schema, channelConfig(fields, values))) {
    const name = error.pointer.split("/")[1];
    if (name && !out[name]) out[name] = "invalid";
  }
  return out;
}

/** A column of the preferences matrix: a channel id and its title. */
export interface PreferenceChannel {
  readonly id: string;
  readonly title: string;
}

/**
 * The matrix columns: the inbox, Web Push when the backend offers it, then the user's channels.
 */
export function preferenceChannels(
  strings: ShellStrings,
  connectors: readonly Connector[],
  channels: readonly Channel[],
): PreferenceChannel[] {
  const push = connectors.some((c) => c.kind === WEB_PUSH_CHANNEL);
  return [
    { id: IN_APP_CHANNEL, title: strings.channelInApp },
    ...(push ? [{ id: WEB_PUSH_CHANNEL, title: strings.channelWebPush }] : []),
    ...channels.map((c) => ({ id: c.id, title: c.title })),
  ];
}

/**
 * Reads whether this browser gets Web Push, as the settings open (spec 05-shell §5.3): `set` gets
 * `unavailable` without a `vapid` key or browser support, else `on` or `off`. A read the browser
 * refuses is `unavailable`, its error to `fail`.
 */
export async function readPushState(
  vapid: string | null | undefined,
  set: (state: "on" | "off" | "unavailable") => void,
  fail: (error: unknown) => void,
): Promise<void> {
  if (!vapid || !pushSupported()) {
    set("unavailable");
    return;
  }
  try {
    set((await pushEndpoint()) ? "on" : "off");
  } catch (error) {
    set("unavailable");
    fail(error);
  }
}

/** Connectors a channel of `target` can be added from: by form or OAuth, for that target. */
export function addableConnectors(
  connectors: readonly Connector[],
  target: ChannelTarget,
): Connector[] {
  return connectors.filter((c) => c.connect !== "none" && c.targets.includes(target));
}

/** A refusal that means the caller has no workspace channels to manage (403, 404, 501). */
export function channelsRefused(error: unknown): boolean {
  return error instanceof ProblemError && [403, 404, 501].includes(error.problem.status);
}

/**
 * The settings' draft with its quiet hours changed by `change`: an incomplete one stays, as the
 * inputs show the draft; `preferencesToSave` drops it. The zone defaults to `zone`.
 */
export function quietHoursDraft(
  prefs: NotificationPreferences,
  change: Partial<NonNullable<NotificationPreferences["quietHours"]>>,
  zone: string,
): NotificationPreferences {
  return { ...prefs, quietHours: { start: "", end: "", tz: zone, ...prefs.quietHours, ...change } };
}

/** The settings' draft as it is saved: only complete quiet hours, an empty zone being `zone`. */
export function preferencesToSave(
  draft: NotificationPreferences,
  zone: string,
): NotificationPreferences {
  return withQuietHours(draft, draft.quietHours?.tz ? {} : { tz: zone }, zone);
}

/**
 * `prefs` with its quiet hours changed by `change`: kept only once start, end and time zone are
 * all set (the contract needs the three), else dropped; the zone defaults to `zone` (the
 * browser's).
 */
export function withQuietHours(
  prefs: NotificationPreferences,
  change: Partial<NonNullable<NotificationPreferences["quietHours"]>>,
  zone: string,
): NotificationPreferences {
  const next = { start: "", end: "", tz: zone, ...prefs.quietHours, ...change };
  const { quietHours: _old, ...rest } = prefs;
  return next.start && next.end && next.tz ? { ...rest, quietHours: next } : rest;
}
