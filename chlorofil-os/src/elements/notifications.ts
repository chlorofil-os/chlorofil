/**
 * The Web Components shell's notification UI, in vanilla DOM on shell-common's
 * rules, as the React shell's: the bell with the unread count, the inbox sheet (mark read,
 * remove, open the card, mark all read, older pages) and the Notifications settings sheet
 * (the user's channels and, for an owner of the root or below L4 while the backend lists them,
 * the workspace's (plan decision 126), from the backend's connectors with generated forms, OAuth
 * connect, edit, test, remove; the preferences matrix, digest and quiet hours; push on this
 * device on a button press only; the watched cards with Stop watching).
 */
import { type CommandRegistry, messageOf, ROOT_ID, selectRole } from "@/core";
import { channelsReturnUrl } from "@/core/browser/history";
import { subscribePush, unsubscribePush } from "@/core/browser/push";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import {
  type Channel,
  type Connector,
  DEFAULT_PREFERENCES,
  type NotificationPreferences,
  preferenceKinds,
  preferenceOf,
  type ServerNotification,
  withPreference,
} from "@/core/notifications";
import { cn } from "@/lib/cn";
import {
  bellCount,
  fieldCheckbox,
  fieldInput,
  fieldSelect,
  focusRing,
  hoverSurface,
  inboxItem,
  readMark,
  toastAction,
  unreadMark,
} from "@/shell-common/classes";
import {
  channelConfig,
  addableConnectors,
  channelEditErrors,
  channelEditFields,
  channelErrors,
  channelsRefused,
  type ChannelField,
  channelFields,
  type ChannelFormValues,
  channelValues,
  type InboxModel,
  kindLabel,
  preferenceChannels,
  readPushState,
} from "@/shell-common/notifications";
import { fill, localDateTime, type ShellStrings } from "@/shell-common/strings";
import { WATCH_TOOL, watchRows } from "@/shell-common/watches";
import { FOCUS_KEY_ATTR, h, iconButton, type IconResolver, keepFocus } from "@/shell-common/dom";
import type { Part } from "./panel";
import { openSheet, type Sheet, type SheetSources } from "./sheets";
import type { InboxController } from "@/shell-common/inboxController";

const call = (registry: CommandRegistry, tool: string) => {
  void registry.callTool(tool, {}, "ui");
};

/** A text button styled as a toast action. */
function textButton(label: string, onClick: () => void, attrs: Record<string, string> = {}) {
  const button = h("button", { type: "button", class: toastAction, ...attrs }, label);
  button.addEventListener("click", onClick);
  return button;
}

/** The bell: the unread count over it and in its label; opens the inbox. */
export function inboxBell(
  inbox: InboxModel,
  registry: CommandRegistry,
  strings: ShellStrings,
  iconResolver: IconResolver | undefined,
): Part {
  const button = iconButton(
    {
      icon: "bell",
      label: strings.inboxButton,
      attrs: { "data-inbox-button": "" },
      onClick: () => call(registry, "ui.inbox.open"),
    },
    iconResolver,
  );
  const count = h("span", { "aria-hidden": "true", class: bellCount });
  const element = h("span", { class: "relative inline-flex shrink-0" }, button.element, count);
  const draw = () => {
    const { unread } = inbox.get();
    button.setLabel(unread > 0 ? fill(strings.inboxUnread, { n: unread }) : strings.inboxButton);
    count.hidden = unread === 0;
    count.setAttribute("data-inbox-count", String(unread));
    count.textContent = unread > 99 ? "99+" : String(unread);
  };
  draw();
  return { element, dispose: inbox.subscribe(draw) };
}

/**
 * The inbox sheet: the user's notifications, newest first; one whose card the inbox's controller
 * (shell-common/inboxController.ts) can open (of this workspace and here, or with more than one
 * workspace of another listed one, opened first) opens it (and is marked read).
 */
export function openInboxSheet(
  host: Element,
  strings: ShellStrings,
  inbox: InboxModel,
  controller: Pick<InboxController, "opens" | "openCard">,
): Sheet {
  const list = h("ol", { "data-sheet-list": "inbox", class: "flex flex-col gap-2" });
  const readAll = textButton(strings.markAllRead, () => void inbox.markAllRead(), {
    "data-inbox-read-all": "",
  });
  const more = h("button", { type: "button", class: toastAction, hidden: true }, strings.inboxMore);
  more.addEventListener("click", () => void inbox.more());
  const body = h(
    "div",
    { class: "flex flex-col gap-3" },
    h("div", { class: "flex justify-end" }, readAll),
    list,
    more,
  );
  const sheet = openSheet(host, strings.inboxTitle, strings.close, body, "inbox");
  const item = (n: ServerNotification) => {
    const unread = n.readAt === null;
    const text = controller.opens(n)
      ? h(
          "button",
          {
            type: "button",
            "data-notification-open": "",
            class: cn("rounded-sm text-left font-medium hover:underline", focusRing),
          },
          n.text,
        )
      : h("p", { class: "font-medium" }, n.text);
    text.addEventListener("click", () => {
      if (text instanceof HTMLButtonElement) controller.openCard(n);
    });
    return h(
      "li",
      {
        "data-notification": n.id,
        "data-kind": n.kind,
        "data-unread": unread,
        class: inboxItem,
      },
      h("span", { "aria-hidden": "true", class: unread ? unreadMark : readMark }),
      h(
        "div",
        { class: "min-w-0 flex-1" },
        h(
          "p",
          { class: "text-xs text-muted-foreground" },
          `${localDateTime(n.createdAt)} · ${n.actor?.name ?? kindLabel(strings, n.kind)}`,
        ),
        text,
      ),
      unread
        ? textButton(strings.markRead, () => void inbox.markRead([n.id]), {
            "data-notification-read": "",
          })
        : null,
      textButton(strings.removeNotification, () => void inbox.remove(n.id), {
        "data-notification-remove": "",
      }),
    );
  };
  const draw = () => {
    const state = inbox.get();
    readAll.setAttribute("aria-disabled", state.unread === 0 ? "true" : "false");
    more.hidden = !state.next;
    list.replaceChildren(
      ...(state.loaded && state.items.length === 0
        ? [h("li", { class: "text-sm italic text-muted-foreground" }, strings.inboxEmpty)]
        : state.items.map(item)),
    );
  };
  draw();
  const off = inbox.subscribe(draw);
  sheet.dialog.addEventListener("close", off);
  return sheet;
}

/** A primary text button (Add, Save, Connect, Enable). */
function primaryButton(label: string, attrs: Record<string, string> = {}, type = "button") {
  return h(
    "button",
    {
      type,
      ...attrs,
      class: cn(
        "self-start rounded-sm bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground",
        focusRing,
      ),
    },
    label,
  );
}

let fieldIds = 0;

/**
 * One generated field: its input element (filled from `values`, which it keeps current), label,
 * help and error line; `placeholder` for a kept secret.
 */
function fieldRow(
  field: ChannelField,
  strings: ShellStrings,
  values: Record<string, string | boolean>,
  placeholder?: string,
): { readonly element: HTMLElement; readonly showError: (error?: "required" | "invalid") => void } {
  fieldIds += 1;
  const id = `chlorofil-field-${fieldIds}`;
  const label = `${field.label}${field.required ? " *" : ""}`;
  const error = h("p", { id: `${id}-error`, class: "text-xs text-destructive", hidden: true });
  const value = values[field.name];
  if (field.input === "checkbox") {
    const box = h("input", { type: "checkbox", class: fieldCheckbox });
    box.checked = value === true;
    box.addEventListener("change", () => (values[field.name] = box.checked));
    return {
      element: h(
        "label",
        { "data-field": field.name, class: "flex items-center gap-2 text-sm" },
        box,
        label,
      ),
      showError: () => undefined,
    };
  }
  const input =
    field.input === "select"
      ? h(
          "select",
          { id, class: fieldSelect },
          h("option", { value: "" }),
          ...(field.options ?? []).map((o) => h("option", { value: o }, o)),
        )
      : h("input", {
          id,
          type: field.input,
          class: fieldInput,
          placeholder,
          ...(field.integer ? { step: 1 } : {}),
        });
  input.value = typeof value === "string" ? value : "";
  input.addEventListener("input", () => (values[field.name] = input.value));
  input.addEventListener("change", () => (values[field.name] = input.value));
  const help = field.description
    ? h("p", { class: "text-xs text-muted-foreground" }, field.description)
    : null;
  return {
    element: h(
      "div",
      { "data-field": field.name, class: "flex flex-col gap-1" },
      h("label", { for: id, class: "text-xs text-muted-foreground" }, label),
      input,
      help,
      error,
    ),
    showError: (kind) => {
      error.hidden = !kind;
      error.textContent =
        kind === "required" ? strings.fieldRequired : kind ? strings.fieldInvalid : "";
      if (kind) error.setAttribute("data-field-error", kind);
      else error.removeAttribute("data-field-error");
      input.setAttribute("aria-invalid", kind ? "true" : "false");
      if (kind) input.setAttribute("aria-describedby", `${id}-error`);
      else input.removeAttribute("aria-describedby");
    },
  };
}

/** What one channel section works with. */
interface ChannelSectionOptions {
  readonly api: NotificationsApi;
  readonly target: ChannelTarget;
  readonly connectors: readonly Connector[];
  readonly strings: ShellStrings;
  readonly heading: string;
  readonly hint?: string;
  readonly empty: string;
  /** A list refused for access (403, 404, 501) hides the section instead of reporting it. */
  readonly optional?: boolean;
  /** Each list read (the user's channels are the preference matrix's columns). */
  readonly onList?: (channels: readonly Channel[]) => void;
  readonly say: (status: string) => void;
  readonly fail: (error: unknown) => void;
}

/**
 * One list of channels of `target`, as the React shell's `ChannelSection`: each row with Edit
 * (title, on / off and a form connector's config, secrets left empty kept), Send test and Remove,
 * then Add (a generated form validated before it is sent, or Connect for an OAuth connector,
 * which leaves for the backend's flow and returns to `#/settings/channels`). `reload` reads the
 * list again.
 */
function channelSection(options: ChannelSectionOptions): {
  readonly element: HTMLElement;
  readonly reload: () => Promise<void>;
} {
  const { api, target, connectors, strings, say, fail } = options;
  let channels: readonly Channel[] = [];
  let editing: string | null = null;
  let form: { readonly id: string; readonly element: HTMLElement } | null = null;
  const list = h("ul", { class: "mt-2 flex flex-col gap-1" });
  const element = h(
    "section",
    {
      "aria-label": options.heading,
      "data-section": target === "user" ? "channels" : "workspace-channels",
    },
    h("h3", { class: "text-sm font-semibold" }, options.heading),
    options.hint ? h("p", { class: "mt-1 text-xs text-muted-foreground" }, options.hint) : null,
    list,
  );
  const reload = () =>
    api.channels(target).then(
      (next) => {
        channels = next;
        options.onList?.(next);
        draw();
      },
      (error: unknown) => {
        if (options.optional && channelsRefused(error)) element.remove();
        else fail(error);
      },
    );
  const editForm = (channel: Channel) => {
    const connector = connectors.find((c) => c.kind === channel.kind);
    const form = connector?.connect === "form" ? connector : undefined;
    const fields = form ? channelEditFields(form) : [];
    const values: Record<string, string | boolean> = { ...channelValues(fields, channel.config) };
    const secrets = new Set(form?.secretFields ?? []);
    const name = h("input", { class: fieldInput, maxlength: 100 });
    name.value = channel.title;
    const enabled = h("input", {
      type: "checkbox",
      class: fieldCheckbox,
      "data-channel-enabled": "",
    });
    enabled.checked = channel.enabled;
    const rows = fields.map((field) => ({
      field,
      row: fieldRow(
        field,
        strings,
        values,
        secrets.has(field.name) ? strings.secretKept : undefined,
      ),
    }));
    const cancel = h(
      "button",
      {
        type: "button",
        class: cn(
          "rounded-sm border border-border bg-card px-3.5 py-2 text-sm font-medium",
          hoverSurface,
          focusRing,
        ),
        [FOCUS_KEY_ATTR]: `edit:${channel.id}`,
      },
      strings.cancelEdit,
    );
    cancel.addEventListener("click", () => {
      editing = null;
      draw();
    });
    const edit = h(
      "form",
      {
        novalidate: true,
        "data-edit-channel": channel.id,
        class: "flex flex-col gap-2 rounded-md border border-border p-3",
      },
      h(
        "label",
        { class: "flex flex-col gap-1 text-xs text-muted-foreground" },
        strings.channelName,
        name,
      ),
      h(
        "label",
        { class: "flex items-center gap-2 text-sm text-foreground" },
        enabled,
        strings.channelEnabled,
      ),
      ...rows.map((r) => r.row.element),
      h(
        "div",
        { class: "flex gap-2" },
        primaryButton(
          strings.saveChannel,
          { "data-channel-save": "", [FOCUS_KEY_ATTR]: `edit:${channel.id}` },
          "submit",
        ),
        cancel,
      ),
    );
    edit.addEventListener("submit", (event) => {
      event.preventDefault();
      const errors = form ? channelEditErrors(form, fields, { ...values }) : {};
      for (const { field, row } of rows) row.showError(errors[field.name]);
      if (Object.keys(errors).length > 0) return;
      const title = name.value.trim();
      api
        .updateChannel(target, channel.id, {
          ...(title ? { title } : {}),
          enabled: enabled.checked,
          ...(form ? { config: channelConfig(fields, { ...values }) } : {}),
        })
        .then((saved) => {
          editing = null;
          say(fill(strings.channelSaved, { title: saved.title }));
          return reload();
        }, fail);
    });
    return edit;
  };
  /** The open edit form of `channel`, kept with its draft while the list is drawn again. */
  const formOf = (channel: Channel) => {
    if (form?.id !== channel.id) form = { id: channel.id, element: editForm(channel) };
    return form.element;
  };
  const row = (channel: Channel) => {
    const open = editing === channel.id;
    const edit = textButton(
      strings.editChannel,
      () => {
        editing = open ? null : channel.id;
        draw();
      },
      {
        "data-channel-edit": "",
        "aria-expanded": String(open),
        [FOCUS_KEY_ATTR]: `edit:${channel.id}`,
      },
    );
    return h(
      "li",
      {
        "aria-label": channel.title,
        "data-channel": channel.id,
        "data-channel-kind": channel.kind,
        "data-channel-off": channel.enabled ? null : "",
        class: "flex flex-col gap-1 py-1",
      },
      h(
        "div",
        { class: "flex items-center gap-2" },
        h(
          "span",
          { class: "min-w-0 flex-1 truncate text-sm" },
          channel.title,
          h("span", { class: "ml-2 text-xs text-muted-foreground" }, channel.kind),
          channel.enabled
            ? null
            : h("span", { class: "ml-2 text-xs text-muted-foreground" }, strings.channelOff),
        ),
        edit,
        textButton(
          strings.testChannel,
          () => {
            api
              .testChannel(target, channel.id)
              .then(() => say(fill(strings.testSent, { title: channel.title })), fail);
          },
          { [FOCUS_KEY_ATTR]: `test:${channel.id}` },
        ),
        textButton(
          strings.removeChannel,
          () => {
            api.removeChannel(target, channel.id).then(reload, fail);
          },
          { [FOCUS_KEY_ATTR]: `remove:${channel.id}` },
        ),
      ),
      open ? formOf(channel) : null,
    );
  };
  const draw = () => {
    if (editing !== form?.id) form = null;
    keepFocus(list, () =>
      list.replaceChildren(
        ...(channels.length === 0
          ? [h("li", { class: "text-sm text-muted-foreground" }, options.empty)]
          : channels.map(row)),
      ),
    );
  };
  const choices = addableConnectors(connectors, target);
  if (choices.length > 0) element.append(addChannel(options, choices, () => void reload()));
  draw();
  return { element, reload };
}

/**
 * Add a channel: the connector, then its generated form (validated against its `configSchema`
 * before it is sent) or Connect (an OAuth connector: the browser goes to the backend's
 * `redirectUrl`).
 */
function addChannel(
  { api, target, strings, fail }: ChannelSectionOptions,
  choices: readonly Connector[],
  added: () => void,
): HTMLElement {
  const kindId = target === "user" ? "chlorofil-channel-kind" : "chlorofil-channel-kind-workspace";
  const kindSelect = h(
    "select",
    { id: kindId, class: fieldSelect },
    ...choices.map((c) => h("option", { value: c.kind }, c.title)),
  );
  const form = h("form", { novalidate: true, class: "flex flex-col gap-2" });
  const drawForm = () => {
    const connector = choices.find((c) => c.kind === kindSelect.value) ?? choices[0];
    if (!connector) return;
    if (connector.connect === "oauth") {
      const connect = primaryButton(fill(strings.connectChannel, { title: connector.title }), {
        "data-connect": connector.kind,
      });
      connect.addEventListener("click", () => {
        api
          .connect(target, connector.kind, channelsReturnUrl())
          .then((url) => location.assign(url), fail);
      });
      form.replaceChildren(h("div", {}, connect));
      form.onsubmit = (event) => event.preventDefault();
      return;
    }
    const fields = channelFields(connector);
    const values: Record<string, string | boolean> = {};
    const name = h("input", { class: fieldInput, maxlength: 100, placeholder: connector.title });
    const rows = fields.map((field) => ({ field, row: fieldRow(field, strings, values) }));
    form.replaceChildren(
      h(
        "label",
        { class: "flex flex-col gap-1 text-xs text-muted-foreground" },
        strings.channelName,
        name,
      ),
      ...rows.map((r) => r.row.element),
      primaryButton(strings.addChannel, {}, "submit"),
    );
    form.onsubmit = (event) => {
      event.preventDefault();
      const formValues: ChannelFormValues = { ...values };
      const errors = channelErrors(connector, fields, formValues);
      for (const { field, row } of rows) row.showError(errors[field.name]);
      if (Object.keys(errors).length > 0) return;
      api
        .addChannel(target, {
          kind: connector.kind,
          ...(name.value.trim() ? { title: name.value.trim() } : {}),
          config: channelConfig(fields, formValues),
        })
        .then(() => {
          drawForm();
          added();
        }, fail);
    };
  };
  kindSelect.addEventListener("change", drawForm);
  drawForm();
  return h(
    "div",
    {
      "data-add-channel": "",
      class: "mt-3 flex flex-col gap-2 rounded-md border border-border p-3",
    },
    h("label", { for: kindId, class: "text-xs text-muted-foreground" }, strings.channelKind),
    kindSelect,
    form,
  );
}

/**
 * The Notifications settings sheet: the user's channels, the workspace's (for an owner of the
 * root, or below L4 while the backend lists them), preferences, push, the watched cards (read again
 * on open, redrawn on every change; Stop watching through `workspace.watch`). Every request goes to
 * `api`; failures show in the sheet.
 */
export function openNotificationSettings(
  host: Element,
  { strings, store, registry }: SheetSources,
  api: NotificationsApi,
  seenKinds: readonly string[],
): Sheet {
  const connectors = api.connectors();
  const vapid = api.vapidPublicKey();
  let channels: readonly Channel[] = [];
  let prefs: NotificationPreferences = DEFAULT_PREFERENCES;
  const failure = h("p", { role: "alert", class: "text-sm text-destructive", hidden: true });
  const status = h("p", {
    "aria-live": "polite",
    "data-settings-status": "",
    class: "text-sm text-muted-foreground",
  });
  const fail = (error: unknown) => {
    failure.hidden = false;
    failure.textContent = fill(strings.settingsFailed, { message: messageOf(error) });
  };
  const say = (text: string) => (status.textContent = text);

  const user = channelSection({
    api,
    target: "user",
    connectors,
    strings,
    heading: strings.channelsHeading,
    empty: strings.channelsEmpty,
    onList: (list) => {
      channels = list;
      drawMatrix();
    },
    say,
    fail,
  });
  const rootRole = selectRole(store.getState(), ROOT_ID);
  const team =
    rootRole === undefined || rootRole === "owner"
      ? channelSection({
          api,
          target: "workspace",
          connectors,
          strings,
          heading: strings.workspaceChannelsHeading,
          hint: strings.workspaceChannelsHint,
          empty: strings.workspaceChannelsEmpty,
          optional: rootRole === undefined,
          say,
          fail,
        })
      : null;

  const matrix = h("div", { class: "mt-2 overflow-x-auto" });
  function drawMatrix(): void {
    const columns = preferenceChannels(strings, connectors, channels);
    const head = h(
      "tr",
      {},
      h("th"),
      ...columns.map((c) =>
        h(
          "th",
          { scope: "col", class: "px-2 py-1 text-xs font-medium text-muted-foreground" },
          c.title,
        ),
      ),
    );
    const rows = preferenceKinds(prefs, seenKinds).map((kind) =>
      h(
        "tr",
        { "data-pref-kind": kind },
        h(
          "th",
          { scope: "row", class: "py-1 pr-2 text-left font-normal" },
          kindLabel(strings, kind),
        ),
        ...columns.map((c) => {
          const box = h("input", {
            type: "checkbox",
            class: fieldCheckbox,
            "data-pref-channel": c.id,
            "aria-label": `${kindLabel(strings, kind)} · ${c.title}`,
          });
          box.checked = preferenceOf(prefs, kind, c.id) === "on";
          box.addEventListener("change", () => {
            prefs = withPreference(prefs, kind, c.id, box.checked ? "on" : "off");
          });
          return h("td", { class: "px-2 py-1 text-center" }, box);
        }),
      ),
    );
    matrix.replaceChildren(
      h(
        "table",
        { class: "w-full border-collapse text-sm" },
        h("thead", {}, head),
        h("tbody", {}, ...rows),
      ),
    );
  }
  const digest = h(
    "select",
    { class: fieldSelect },
    ...(["instant", "hourly", "daily"] as const).map((d) =>
      h("option", { value: d }, strings.digestOptions[d]),
    ),
  );
  digest.addEventListener("change", () => {
    prefs = { ...prefs, digest: digest.value as NotificationPreferences["digest"] };
  });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const from = h("input", { type: "time", class: fieldInput });
  const to = h("input", { type: "time", class: fieldInput });
  const tz = h("input", { class: cn(fieldInput, "w-40"), placeholder: zone });
  const save = h(
    "button",
    {
      type: "button",
      "data-save-preferences": "",
      class: cn(
        "rounded-sm bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground",
        focusRing,
      ),
    },
    strings.savePreferences,
  );
  save.addEventListener("click", () => {
    const { quietHours: _old, ...rest } = prefs;
    const quiet =
      from.value && to.value ? { start: from.value, end: to.value, tz: tz.value || zone } : null;
    api.setPreferences(quiet ? { ...rest, quietHours: quiet } : rest).then((saved) => {
      prefs = saved;
      say(strings.preferencesSaved);
    }, fail);
  });
  const label = (text: string, input: HTMLElement) =>
    h("label", { class: "flex flex-col gap-1 text-xs text-muted-foreground" }, text, input);

  const push = h("div", { class: "mt-2 flex items-center gap-3 text-sm" });
  const drawPush = (state: "on" | "off" | "denied" | "unavailable") => {
    if (state === "unavailable" || state === "denied") {
      push.replaceChildren(
        h(
          "span",
          { class: "text-muted-foreground" },
          state === "denied" ? strings.pushDenied : strings.pushUnavailable,
        ),
      );
      return;
    }
    if (state === "on") {
      push.replaceChildren(
        h("span", {}, strings.pushOn),
        textButton(strings.pushDisable, () => {
          unsubscribePush()
            .then((endpoint) => (endpoint ? api.removePushSubscription(endpoint) : undefined))
            .then(() => drawPush("off"), fail);
        }),
      );
      return;
    }
    const enable = h(
      "button",
      {
        type: "button",
        "data-push-enable": "",
        class: cn(
          "rounded-sm bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground",
          focusRing,
        ),
      },
      strings.pushEnable,
    );
    enable.addEventListener("click", () => {
      if (!vapid) return;
      subscribePush(vapid)
        .then(async (outcome) => {
          if (outcome.state !== "subscribed") {
            drawPush(outcome.state);
            return;
          }
          await api.addPushSubscription(outcome.subscription);
          drawPush("on");
          say(strings.pushOn);
        })
        .catch(fail);
    });
    push.replaceChildren(enable);
  };
  void readPushState(vapid, drawPush, fail);

  const watchList = h("ul", { class: "mt-2 flex flex-col gap-1" });
  const drawWatches = () => {
    const rows = watchRows(api.watches.get(), store.getState().tree, strings);
    watchList.replaceChildren(
      ...(rows.length === 0
        ? [h("li", { class: "text-sm text-muted-foreground" }, strings.watchingEmpty)]
        : rows.map((row) =>
            h(
              "li",
              {
                "aria-label": row.title,
                "data-watch": row.cardId,
                "data-watch-subtree": row.subtree ? "" : null,
                "data-watch-inaccessible": row.inaccessible ? "" : null,
                class: "flex items-center gap-2 py-1",
              },
              h(
                "span",
                { class: "min-w-0 flex-1 truncate text-sm" },
                row.title,
                ...(row.subtree
                  ? [
                      h(
                        "span",
                        { class: "ml-2 text-xs text-muted-foreground" },
                        strings.watchingSubtree,
                      ),
                    ]
                  : []),
                ...(row.inaccessible
                  ? [
                      h(
                        "span",
                        { class: "ml-2 text-xs text-destructive" },
                        strings.watchingInaccessible,
                      ),
                    ]
                  : []),
              ),
              textButton(
                strings.unwatch,
                () => {
                  void registry.callTool(WATCH_TOOL, { cardId: row.cardId, watching: false }, "ui");
                },
                { "data-watch-stop": "" },
              ),
            ),
          )),
    );
  };
  const offWatches = api.watches.subscribe(drawWatches);
  drawWatches();

  const section = (name: string, title: string, ...children: HTMLElement[]) =>
    h(
      "section",
      { "aria-label": title, "data-section": name },
      h("h3", { class: "text-sm font-semibold" }, title),
      ...children,
    );
  const body = h(
    "div",
    { "data-sheet-body": "notifications", class: "flex flex-col gap-6" },
    failure,
    status,
    user.element,
    team?.element ?? null,
    section(
      "preferences",
      strings.preferencesHeading,
      matrix,
      h(
        "div",
        { class: "mt-3 flex flex-wrap items-end gap-3" },
        label(strings.digestLabel, digest),
        h(
          "fieldset",
          { class: "flex items-end gap-2" },
          h("legend", { class: "text-xs text-muted-foreground" }, strings.quietHours),
          label(strings.quietFrom, from),
          label(strings.quietTo, to),
          label(strings.quietZone, tz),
        ),
        save,
      ),
    ),
    section("watching", strings.watchingHeading, watchList),
    section("push", strings.pushHeading, push),
  );
  drawMatrix();
  const sheet = openSheet(
    host,
    strings.notificationSettingsTitle,
    strings.close,
    body,
    "notifications",
  );
  sheet.dialog.addEventListener("close", offWatches, { once: true });
  void api.watches.refresh();
  void user.reload();
  void team?.reload();
  api.preferences().then((loaded) => {
    prefs = loaded;
    digest.value = loaded.digest;
    from.value = loaded.quietHours?.start ?? "";
    to.value = loaded.quietHours?.end ?? "";
    tz.value = loaded.quietHours?.tz ?? "";
    drawMatrix();
  }, fail);
  return sheet;
}
