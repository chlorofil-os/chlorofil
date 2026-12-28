/**
 * The Web Components shell's notification UI (spec 05-shell §5): the bell with the unread count, the
 * inbox sheet and the Notifications settings sheet with its channel lists.
 */
import type { CommandRegistry } from "@/core";
import type { NotificationsApi } from "@/core/browser/services";
import {
  type Channel,
  preferenceKinds,
  preferenceOf,
  type ServerNotification,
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
  type ChannelFormController,
  type ChannelSectionSnapshot,
  createAddChannel,
  createChannelSection,
  createEditChannel,
} from "@/shell-common/channelsController";
import type { ShellContext, Stop } from "@/shell-common/controller";
import { type ChannelField, type InboxModel, kindLabel } from "@/shell-common/notifications";
import {
  createNotificationSettingsController,
  createWatchingController,
  DIGESTS,
  type NotificationSettingsController,
  type NotificationSettingsSnapshot,
} from "@/shell-common/notificationSettingsController";
import { fill, localDateTime, type ShellStrings } from "@/shell-common/strings";
import type { WatchRow } from "@/shell-common/watches";
import {
  FOCUS_KEY_ATTR,
  h,
  iconButton,
  type IconResolver,
  keepFocus,
  selectOf,
} from "@/shell-common/dom";
import type { Modal } from "@/shell-common/dialog";
import { drawController, showText } from "./drawController";
import type { Part } from "./panel";
import { openSheet } from "./sheets";
import type { InboxController } from "@/shell-common/inboxController";

const call = (registry: CommandRegistry, tool: string) => {
  void registry.callTool(tool, {}, "ui");
};

/** A text button styled as a toast action. */
function actionButton(label: string, onClick: () => void, attrs: Record<string, string> = {}) {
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
): Modal {
  const list = h("ol", { "data-sheet-list": "inbox", class: "flex flex-col gap-2" });
  const readAll = actionButton(strings.markAllRead, () => void inbox.markAllRead(), {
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
        ? actionButton(strings.markRead, () => void inbox.markRead([n.id]), {
            "data-notification-read": "",
          })
        : null,
      actionButton(strings.removeNotification, () => void inbox.remove(n.id), {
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

/** A primary text button, `self-start` in a form. */
function primaryButton(
  label: string,
  attrs: Record<string, string> = {},
  type = "button",
  className = "self-start",
) {
  return h(
    "button",
    {
      type,
      ...attrs,
      class: cn(
        className,
        "rounded-sm bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground",
        focusRing,
      ),
    },
    label,
  );
}

let fieldIds = 0;

/**
 * One generated field: its input element (holding `value`), label, help and error line;
 * `placeholder` for a kept secret.
 */
function fieldRow(
  field: ChannelField,
  strings: ShellStrings,
  value: string | boolean | undefined,
  onChange: (value: string | boolean) => void,
  placeholder?: string,
): { readonly element: HTMLElement; readonly showError: (error?: "required" | "invalid") => void } {
  fieldIds += 1;
  const id = `chlorofil-field-${fieldIds}`;
  const label = `${field.label}${field.required ? " *" : ""}`;
  const error = h("p", { id: `${id}-error`, class: "text-xs text-destructive", hidden: true });
  if (field.input === "checkbox") {
    const box = h("input", { type: "checkbox", class: fieldCheckbox });
    box.checked = value === true;
    box.addEventListener("change", () => onChange(box.checked));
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
  input.addEventListener("input", () => onChange(input.value));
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

/**
 * The name and the generated fields of a channel form. `submit` sends the form, or shows what it
 * refused; the errors stay until the next submit.
 */
function formFields(
  form: ChannelFormController,
  strings: ShellStrings,
  { placeholder, secrets }: { placeholder?: string; secrets?: ReadonlySet<string> },
) {
  const { fields, values, title } = form.snapshot();
  const name = h("input", { class: fieldInput, maxlength: 100, placeholder });
  name.value = title;
  name.addEventListener("input", () => form.setTitle(name.value));
  const rows = fields.map((field) => ({
    field,
    row: fieldRow(
      field,
      strings,
      values[field.name],
      (value) => form.setValue(field.name, value),
      secrets?.has(field.name) ? strings.secretKept : undefined,
    ),
  }));
  return {
    name: h(
      "label",
      { class: "flex flex-col gap-1 text-xs text-muted-foreground" },
      strings.channelName,
      name,
    ),
    rows: rows.map(({ row }) => row.element),
    submit: () => {
      form.submit();
      const { errors } = form.snapshot();
      for (const { field, row } of rows) row.showError(errors[field.name]);
    },
  };
}

/** What one channel section works with. */
type ChannelSectionOptions = Parameters<typeof createChannelSection>[0] & {
  readonly heading: string;
  readonly hint?: string;
  readonly empty: string;
};

/**
 * One list of channels of `target` (channelsController.ts): each row with Edit, Send test and
 * Remove, then Add. The open edit form keeps its draft while the list is drawn again.
 */
function channelSection(options: ChannelSectionOptions): {
  readonly element: HTMLElement;
  readonly start: () => Stop;
} {
  const { api, target, strings, onFailure } = options;
  const section = createChannelSection(options);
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
    section.choices.length > 0
      ? addChannel({
          api,
          target,
          strings,
          choices: section.choices,
          onAdded: section.reload,
          onFailure,
        })
      : null,
  );
  const editForm = (channel: Channel) => {
    const form = createEditChannel({
      api,
      target,
      channel,
      connector: section.connectorOf(channel),
      onDone: section.edited,
      onFailure,
    });
    const enabled = h("input", {
      type: "checkbox",
      class: fieldCheckbox,
      "data-channel-enabled": "",
    });
    enabled.checked = channel.enabled;
    enabled.addEventListener("change", () => form.setEnabled(enabled.checked));
    const { name, rows, submit } = formFields(form, strings, { secrets: form.secrets });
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
    cancel.addEventListener("click", () => section.edited(null));
    const edit = h(
      "form",
      {
        novalidate: true,
        "data-edit-channel": channel.id,
        class: "flex flex-col gap-2 rounded-md border border-border p-3",
      },
      name,
      h(
        "label",
        { class: "flex items-center gap-2 text-sm text-foreground" },
        enabled,
        strings.channelEnabled,
      ),
      ...rows,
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
      submit();
    });
    return edit;
  };
  let edited: { readonly id: string; readonly element: HTMLElement } | null = null;
  const row = (channel: Channel, open: boolean) => {
    if (open && edited?.id !== channel.id) edited = { id: channel.id, element: editForm(channel) };
    const button = (name: string, label: string, onClick: () => void, attrs = {}) =>
      actionButton(label, onClick, { ...attrs, [FOCUS_KEY_ATTR]: `${name}:${channel.id}` });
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
        button("edit", strings.editChannel, () => section.toggleEdit(channel), {
          "data-channel-edit": "",
          "aria-expanded": String(open),
        }),
        button("test", strings.testChannel, () => section.test(channel)),
        button("remove", strings.removeChannel, () => section.remove(channel)),
      ),
      open ? edited?.element : null,
    );
  };
  const draw = ({ channels, hidden, editing }: ChannelSectionSnapshot) => {
    if (hidden) {
      element.remove();
      return;
    }
    if (editing !== edited?.id) edited = null;
    keepFocus(list, () =>
      list.replaceChildren(
        ...(channels.length === 0
          ? [h("li", { class: "text-sm text-muted-foreground" }, options.empty)]
          : channels.map((channel) => row(channel, channel.id === editing))),
      ),
    );
  };
  return { element, start: () => drawController(section, draw) };
}

/**
 * Add a channel: the connector, then its generated form or Connect (an OAuth connector). The form
 * is made again when the connector changes and once a channel was added.
 */
function addChannel(
  options: Parameters<typeof createAddChannel>[0] & { readonly strings: ShellStrings },
): HTMLElement {
  const { target, choices, strings } = options;
  const add = createAddChannel({
    ...options,
    onAdded: () => {
      drawForm();
      options.onAdded();
    },
  });
  const kindId = target === "user" ? "chlorofil-channel-kind" : "chlorofil-channel-kind-workspace";
  const form = h("form", { novalidate: true, class: "flex flex-col gap-2" });
  let submit = (): void => undefined;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submit();
  });
  const drawForm = () => {
    const { connector } = add.snapshot();
    if (!connector) return;
    if (connector.connect === "oauth") {
      const connect = primaryButton(fill(strings.connectChannel, { title: connector.title }), {
        "data-connect": connector.kind,
      });
      connect.addEventListener("click", add.connect);
      form.replaceChildren(h("div", {}, connect));
      submit = () => undefined;
      return;
    }
    const fields = formFields(add, strings, { placeholder: connector.title });
    submit = fields.submit;
    form.replaceChildren(
      fields.name,
      ...fields.rows,
      primaryButton(strings.addChannel, {}, "submit"),
    );
  };
  drawForm();
  return h(
    "div",
    {
      "data-add-channel": "",
      class: "mt-3 flex flex-col gap-2 rounded-md border border-border p-3",
    },
    h("label", { for: kindId, class: "text-xs text-muted-foreground" }, strings.channelKind),
    selectOf(
      { id: kindId, class: fieldSelect },
      choices.map((c) => ({ value: c.kind, label: c.title })),
      choices[0]?.kind ?? "",
      (kind) => {
        add.chooseKind(kind);
        add.setTitle("");
        drawForm();
      },
    ),
    form,
  );
}

/** The preferences matrix; its boxes stay while its rows and columns do. */
function preferenceMatrix(
  settings: NotificationSettingsController,
  strings: ShellStrings,
  seenKinds: readonly string[],
) {
  const element = h("div", { class: "mt-2 overflow-x-auto" });
  let boxes: { readonly box: HTMLInputElement; readonly kind: string; readonly id: string }[] = [];
  let drawn = "";
  const draw = ({ prefs, columns }: NotificationSettingsSnapshot) => {
    const kinds = preferenceKinds(prefs, seenKinds);
    const key = JSON.stringify([columns, kinds]);
    if (key !== drawn) {
      drawn = key;
      boxes = [];
      element.replaceChildren(
        h(
          "table",
          { class: "w-full border-collapse text-sm" },
          h(
            "thead",
            {},
            h(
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
            ),
          ),
          h(
            "tbody",
            {},
            ...kinds.map((kind) =>
              h(
                "tr",
                { "data-pref-kind": kind },
                h(
                  "th",
                  { scope: "row", class: "py-1 pr-2 text-left font-normal" },
                  kindLabel(strings, kind),
                ),
                ...columns.map(({ id, title }) => {
                  const box = h("input", {
                    type: "checkbox",
                    class: fieldCheckbox,
                    "data-pref-channel": id,
                    "aria-label": `${kindLabel(strings, kind)} · ${title}`,
                  });
                  box.addEventListener("change", () =>
                    settings.setPreference(kind, id, box.checked),
                  );
                  boxes.push({ box, kind, id });
                  return h("td", { class: "px-2 py-1 text-center" }, box);
                }),
              ),
            ),
          ),
        ),
      );
    }
    for (const { box, kind, id } of boxes) box.checked = preferenceOf(prefs, kind, id) === "on";
  };
  return { element, draw };
}

/** What the push section shows in `state`. */
function pushControls(
  settings: NotificationSettingsController,
  strings: ShellStrings,
  state: NotificationSettingsSnapshot["push"],
): HTMLElement[] {
  switch (state) {
    case "unavailable":
      return [h("span", { class: "text-muted-foreground" }, strings.pushUnavailable)];
    case "denied":
      return [h("span", { class: "text-muted-foreground" }, strings.pushDenied)];
    case "on":
      return [
        h("span", {}, strings.pushOn),
        actionButton(strings.pushDisable, settings.disablePush),
      ];
    case "off": {
      const enable = primaryButton(strings.pushEnable, { "data-push-enable": "" }, "button", "");
      enable.addEventListener("click", settings.enablePush);
      return [enable];
    }
    default:
      return [];
  }
}

/** One watched card with Stop watching. */
function watchRow(row: WatchRow, strings: ShellStrings, stopWatching: () => void): HTMLElement {
  const note = (shown: boolean, tone: string, text: string) =>
    shown ? h("span", { class: `ml-2 text-xs ${tone}` }, text) : null;
  return h(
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
      note(row.subtree, "text-muted-foreground", strings.watchingSubtree),
      note(row.inaccessible, "text-destructive", strings.watchingInaccessible),
    ),
    actionButton(strings.unwatch, stopWatching, {
      "data-watch-stop": "",
      [FOCUS_KEY_ATTR]: row.cardId,
    }),
  );
}

/**
 * The Notifications settings sheet (notificationSettingsController.ts): the user's channels, the
 * workspace's (for an owner of the root, or below L4 while the backend lists them), preferences,
 * the watched cards and push.
 */
export function openNotificationSettings(
  host: Element,
  context: ShellContext,
  api: NotificationsApi,
  seenKinds: readonly string[],
): Modal {
  const { strings } = context.config;
  const settings = createNotificationSettingsController(context, api);
  const watching = createWatchingController(context, api);
  const failure = h("p", { role: "alert", class: "text-sm text-destructive", hidden: true });
  const status = h("p", {
    "aria-live": "polite",
    "data-settings-status": "",
    class: "text-sm text-muted-foreground",
  });
  const channels = {
    api,
    connectors: settings.connectors,
    strings,
    onStatus: settings.setStatus,
    onFailure: settings.fail,
  };
  const user = channelSection({
    ...channels,
    target: "user",
    heading: strings.channelsHeading,
    empty: strings.channelsEmpty,
    optional: false,
    onList: settings.setChannels,
  });
  const { rootRole } = settings.snapshot();
  const team =
    rootRole === undefined || rootRole === "owner"
      ? channelSection({
          ...channels,
          target: "workspace",
          heading: strings.workspaceChannelsHeading,
          hint: strings.workspaceChannelsHint,
          empty: strings.workspaceChannelsEmpty,
          optional: rootRole === undefined,
        })
      : null;

  const matrix = preferenceMatrix(settings, strings, seenKinds);
  const digest = selectOf(
    { class: fieldSelect },
    DIGESTS.map((value) => ({ value, label: strings.digestOptions[value] })),
    "instant",
    settings.setDigest,
  );
  const quiet = {
    start: h("input", { type: "time", class: fieldInput }),
    end: h("input", { type: "time", class: fieldInput }),
    tz: h("input", { class: cn(fieldInput, "w-40"), placeholder: settings.zone }),
  };
  const quietInputs = Object.entries(quiet) as [keyof typeof quiet, HTMLInputElement][];
  for (const [, input] of quietInputs) {
    input.addEventListener("input", () =>
      settings.setQuiet({
        start: quiet.start.value,
        end: quiet.end.value,
        tz: quiet.tz.value,
      }),
    );
  }
  const save = primaryButton(
    strings.savePreferences,
    { "data-save-preferences": "" },
    "button",
    "",
  );
  save.addEventListener("click", settings.savePrefs);
  const label = (text: string, input: HTMLElement) =>
    h("label", { class: "flex flex-col gap-1 text-xs text-muted-foreground" }, text, input);
  const push = h("div", { class: "mt-2 flex items-center gap-3 text-sm" });
  let shownPush: NotificationSettingsSnapshot["push"] | undefined;
  const draw = (view: NotificationSettingsSnapshot) => {
    failure.hidden = view.failure === null;
    showText(failure, view.failure ?? "");
    showText(status, view.status);
    matrix.draw(view);
    digest.value = view.prefs.digest;
    for (const [part, input] of quietInputs) {
      const value = view.prefs.quietHours?.[part] ?? "";
      if (input.value !== value) input.value = value;
    }
    if (view.push === shownPush) return;
    shownPush = view.push;
    push.replaceChildren(...pushControls(settings, strings, view.push));
  };

  const watchList = h("ul", { class: "mt-2 flex flex-col gap-1" });
  const drawWatches = (rows: readonly WatchRow[]) =>
    keepFocus(watchList, () =>
      watchList.replaceChildren(
        ...(rows.length === 0
          ? [h("li", { class: "text-sm text-muted-foreground" }, strings.watchingEmpty)]
          : rows.map((row) =>
              watchRow(row, strings, () => void watching.stopWatching(row.cardId)),
            )),
      ),
    );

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
    team?.element,
    section(
      "preferences",
      strings.preferencesHeading,
      matrix.element,
      h(
        "div",
        { class: "mt-3 flex flex-wrap items-end gap-3" },
        label(strings.digestLabel, digest),
        h(
          "fieldset",
          { class: "flex items-end gap-2" },
          h("legend", { class: "text-xs text-muted-foreground" }, strings.quietHours),
          label(strings.quietFrom, quiet.start),
          label(strings.quietTo, quiet.end),
          label(strings.quietZone, quiet.tz),
        ),
        save,
      ),
    ),
    section("watching", strings.watchingHeading, watchList),
    section("push", strings.pushHeading, push),
  );
  const sheet = openSheet(
    host,
    strings.notificationSettingsTitle,
    strings.close,
    body,
    "notifications",
  );
  for (const stop of [
    drawController(settings, draw),
    drawController(watching, drawWatches),
    user.start(),
    team?.start(),
  ]) {
    if (stop) sheet.whenClosed(stop);
  }
  return sheet;
}
