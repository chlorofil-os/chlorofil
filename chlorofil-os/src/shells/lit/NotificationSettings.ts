/**
 * The Notifications settings sheet (spec 05-shell §5, decision 126),
 * `<chlorofil-lit-notification-settings>`, opened by `ui.notifications.open` and
 * `#/settings/channels`, as the Solid shell's `NotificationSettings`, `ChannelSection`,
 * `EditChannel`, `AddChannel`, `ChannelFieldInput`, `WatchingList` and notifications.ts: the
 * user's channels; the workspace's channels for an owner of the root, or below L4 (no roles) while
 * the backend lists them; the preferences matrix (`data-pref-kind` × `data-pref-channel`), the
 * digest and quiet hours (`data-save-preferences`); the cards the user watches (`data-watch`, Stop
 * watching, then focus on the list's heading); push on this device (`data-push-enable`).
 * Everything is read when it connects; the status line (`data-settings-status`) and failures show
 * in it. A channel list (`<chlorofil-lit-channel-section>`, `data-section` `channels` or
 * `workspace-channels`) lists each channel (`data-channel`, `data-channel-kind`,
 * `data-channel-off`) with Edit (`data-channel-edit`, the `<chlorofil-lit-edit-channel>` form:
 * title, on / off, a form connector's config with secrets kept unless typed), Send test and Remove,
 * then Add (`<chlorofil-lit-add-channel>`, `data-add-channel`: the connector, then its generated
 * form, validated before it is sent, or Connect for an OAuth connector). The rules are
 * shell-common/notifications.ts's and core's.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { type CardNode, messageOf, ROOT_ID, type Role, selectRole } from "@/core";
import { channelsReturnUrl } from "@/core/browser/history";
import { subscribePush, unsubscribePush } from "@/core/browser/push";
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
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect, toastAction } from "@/shell-common/classes";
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
  preferenceChannels,
  preferencesToSave,
  quietHoursDraft,
  readPushState,
} from "@/shell-common/notifications";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { WATCH_TOOL, watchRows } from "@/shell-common/watches";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { ShellElement, uniqueId } from "./element";
import { Listen } from "./reactive";
import type { LitShell } from "./shell";

const DIGESTS = ["instant", "hourly", "daily"] as const;

/** Whether this browser has a push subscription: unknown until asked. */
type PushState = "unknown" | "on" | "off" | "denied" | "unavailable";

/** Quiet hours as the inputs change them. */
type QuietChange = Partial<NonNullable<NotificationPreferences["quietHours"]>>;

/** The browser's time zone, quiet hours' default. */
const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** One generated input of a channel form (spec 07-commands §10 subset). */
function channelFieldInput(
  field: ChannelField,
  value: string | boolean | undefined,
  error: "required" | "invalid" | undefined,
  strings: ShellStrings,
  onChange: (value: string | boolean) => void,
  placeholder?: string,
): TemplateResult {
  const label = `${field.label}${field.required ? " *" : ""}`;
  if (field.input === "checkbox") {
    return html`<label
      class="flex items-center gap-2 text-sm text-foreground"
      data-field=${field.name}
    >
      <input
        type="checkbox"
        class=${fieldCheckbox}
        .checked=${live(value === true)}
        @change=${(event: Event) => {
          onChange(inputChecked(event));
        }}
      />
      ${label}
    </label>`;
  }
  const id = uniqueId();
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const described = error ? errorId : field.description ? helpId : nothing;
  const text = typeof value === "string" ? value : "";
  const control =
    field.input === "select"
      ? html`<select
          id=${id}
          class=${fieldSelect}
          aria-invalid=${error ? "true" : nothing}
          aria-describedby=${described}
          @change=${(event: Event) => {
            onChange(inputValue(event));
          }}
        >
          <option value="" .selected=${live(text === "")}></option>
          ${(field.options ?? []).map(
            (option) =>
              html`<option value=${option} .selected=${live(text === option)}>${option}</option>`,
          )}
        </select>`
      : html`<input
          id=${id}
          type=${field.input}
          class=${fieldInput}
          .value=${live(text)}
          aria-invalid=${error ? "true" : nothing}
          aria-describedby=${described}
          placeholder=${placeholder ?? nothing}
          step=${field.integer ? "1" : nothing}
          @input=${(event: Event) => {
            onChange(inputValue(event));
          }}
        />`;
  return html`<div class="flex flex-col gap-1" data-field=${field.name}>
    <label for=${id} class="text-xs text-muted-foreground">${label}</label>
    ${control}
    ${field.description && !error
      ? html`<p id=${helpId} class="text-xs text-muted-foreground">${field.description}</p>`
      : nothing}
    ${error
      ? html`<p id=${errorId} data-field-error=${error} class="text-xs text-destructive">
          ${error === "required" ? strings.fieldRequired : strings.fieldInvalid}
        </p>`
      : nothing}
  </div>`;
}

export class LitNotificationSettings extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    api: { attribute: false },
    seenKinds: { attribute: false },
    channels: { state: true },
    prefs: { state: true },
    status: { state: true },
    failure: { state: true },
    push: { state: true },
  };

  declare shell: LitShell;
  declare api: NotificationsApi;
  declare seenKinds: readonly string[] | undefined;
  onClose: (() => void) | undefined;
  declare channels: readonly Channel[];
  declare prefs: NotificationPreferences;
  declare status: string;
  declare failure: string | null;
  declare push: PushState;
  private rootRole: WorkspaceController<Role | null | undefined> | undefined;
  private tree: WorkspaceController<CardNode> | undefined;
  private connectors: readonly Connector[] = [];
  private vapid: string | null | undefined;
  private alive = false;
  private readonly titleId = uniqueId();

  constructor() {
    super();
    this.channels = [];
    this.prefs = DEFAULT_PREFERENCES;
    this.status = "";
    this.failure = null;
    this.push = "unknown";
  }

  override connectedCallback(): void {
    if (!this.rootRole) {
      const { store } = this.shell.context;
      this.rootRole = new WorkspaceController(this, store, (state) => selectRole(state, ROOT_ID));
      this.tree = new WorkspaceController(this, store, (state) => state.tree);
      const watches = this.api.watches;
      new Listen(this, (changed) => watches.subscribe(() => changed()));
    }
    super.connectedCallback();
    if (this.alive) return;
    this.alive = true;
    const api = this.api;
    this.connectors = api.connectors();
    this.vapid = api.vapidPublicKey();
    void api.watches.refresh();
    api.preferences().then((loaded) => {
      if (this.alive) this.prefs = loaded;
    }, this.fail);
    void readPushState(
      this.vapid,
      (state) => {
        if (this.alive) this.push = state;
      },
      this.fail,
    );
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.alive = false;
  }

  private get strings(): ShellStrings {
    return this.shell.context.config.strings;
  }

  private readonly fail = (error: unknown) => {
    if (this.alive) this.failure = fill(this.strings.settingsFailed, { message: messageOf(error) });
  };

  private readonly setStatus = (text: string) => {
    this.status = text;
  };

  private readonly close = () => {
    this.onClose?.();
  };

  private kindText(kind: string): string {
    const strings = this.strings;
    return kind === ANY_KIND
      ? (strings.notificationKinds[ANY_KIND] ?? kind)
      : kindLabel(strings, kind);
  }

  private setQuiet(change: QuietChange): void {
    this.prefs = quietHoursDraft(this.prefs, change, browserZone());
  }

  private readonly savePrefs = () =>
    void this.api.setPreferences(preferencesToSave(this.prefs, browserZone())).then((saved) => {
      if (!this.alive) return;
      this.prefs = saved;
      this.status = this.strings.preferencesSaved;
    }, this.fail);

  private readonly enablePush = () => {
    const vapid = this.vapid;
    if (!vapid) return;
    void (async () => {
      try {
        const outcome = await subscribePush(vapid);
        if (outcome.state !== "subscribed") {
          this.push = outcome.state;
          return;
        }
        await this.api.addPushSubscription(outcome.subscription);
        this.push = "on";
        this.status = this.strings.pushOn;
      } catch (error) {
        this.fail(error);
      }
    })();
  };

  private readonly disablePush = () =>
    void (async () => {
      try {
        const endpoint = await unsubscribePush();
        if (endpoint) await this.api.removePushSubscription(endpoint);
        this.push = "off";
      } catch (error) {
        this.fail(error);
      }
    })();

  private section(target: ChannelTarget, optional: boolean): TemplateResult {
    const strings = this.strings;
    const user = target === "user";
    return html`<chlorofil-lit-channel-section
      .api=${this.api}
      .target=${target}
      .connectors=${this.connectors}
      .strings=${strings}
      .heading=${user ? strings.channelsHeading : strings.workspaceChannelsHeading}
      .hint=${user ? undefined : strings.workspaceChannelsHint}
      .empty=${user ? strings.channelsEmpty : strings.workspaceChannelsEmpty}
      .optional=${optional}
      .onList=${user
        ? (list: readonly Channel[]) => {
            this.channels = list;
          }
        : undefined}
      .onStatus=${this.setStatus}
      .onFailure=${this.fail}
    ></chlorofil-lit-channel-section>`;
  }

  private preferences(): TemplateResult {
    const strings = this.strings;
    const columns = preferenceChannels(strings, this.connectors, this.channels);
    const kinds = preferenceKinds(this.prefs, this.seenKinds ?? []);
    const prefs = this.prefs;
    const zone = browserZone();
    const quiet = (key: keyof QuietChange) => (event: Event) => {
      this.setQuiet({ [key]: inputValue(event) });
    };
    return html`<section aria-label=${strings.preferencesHeading} data-section="preferences">
      <h3 class="text-sm font-semibold text-foreground">${strings.preferencesHeading}</h3>
      <div class="mt-2 overflow-x-auto">
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th></th>
              ${columns.map(
                (column) =>
                  html`<th scope="col" class="px-2 py-1 text-xs font-medium text-muted-foreground">
                    ${column.title}
                  </th>`,
              )}
            </tr>
          </thead>
          <tbody>
            ${repeat(
              kinds,
              (kind) => kind,
              (kind) =>
                html`<tr data-pref-kind=${kind}>
                  <th scope="row" class="py-1 pr-2 text-left font-normal text-foreground">
                    ${this.kindText(kind)}
                  </th>
                  ${columns.map(
                    (column) =>
                      html`<td class="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          class=${fieldCheckbox}
                          data-pref-channel=${column.id}
                          aria-label=${`${this.kindText(kind)} · ${column.title}`}
                          .checked=${live(preferenceOf(prefs, kind, column.id) === "on")}
                          @change=${(event: Event) => {
                            this.prefs = withPreference(
                              this.prefs,
                              kind,
                              column.id,
                              inputChecked(event) ? "on" : "off",
                            );
                          }}
                        />
                      </td>`,
                  )}
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
      <div class="mt-3 flex flex-wrap items-end gap-3">
        <label class="flex flex-col gap-1 text-xs text-muted-foreground">
          ${strings.digestLabel}
          <select
            class=${fieldSelect}
            @change=${(event: Event) => {
              const digest = DIGESTS.find((d) => d === inputValue(event));
              if (digest) this.prefs = { ...this.prefs, digest };
            }}
          >
            ${DIGESTS.map(
              (digest) =>
                html`<option value=${digest} .selected=${live(prefs.digest === digest)}>
                  ${strings.digestOptions[digest]}
                </option>`,
            )}
          </select>
        </label>
        <fieldset class="flex items-end gap-2">
          <legend class="text-xs text-muted-foreground">${strings.quietHours}</legend>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            ${strings.quietFrom}
            <input
              type="time"
              class=${fieldInput}
              .value=${live(prefs.quietHours?.start ?? "")}
              @input=${quiet("start")}
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            ${strings.quietTo}
            <input
              type="time"
              class=${fieldInput}
              .value=${live(prefs.quietHours?.end ?? "")}
              @input=${quiet("end")}
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            ${strings.quietZone}
            <input
              class=${cn(fieldInput, "w-40")}
              .value=${live(prefs.quietHours?.tz ?? "")}
              placeholder=${zone}
              @input=${quiet("tz")}
            />
          </label>
        </fieldset>
        <button
          type="button"
          class=${textButton("primary")}
          data-save-preferences=""
          @click=${this.savePrefs}
        >
          ${strings.savePreferences}
        </button>
      </div>
    </section>`;
  }

  private watching(tree: CardNode): TemplateResult {
    const strings = this.strings;
    const { context } = this.shell;
    const rows = watchRows(this.api.watches.get(), tree, strings);
    return html`<section aria-label=${strings.watchingHeading} data-section="watching">
      <h3
        data-watching-heading=""
        tabindex="-1"
        class="text-sm font-semibold text-foreground focus:outline-none"
      >
        ${strings.watchingHeading}
      </h3>
      ${rows.length > 0
        ? html`<ul class="mt-2 flex flex-col gap-1">
            ${repeat(
              rows,
              (row) => row.id,
              (row) =>
                html`<li
                  aria-label=${row.title}
                  data-watch=${row.cardId}
                  data-watch-subtree=${row.subtree ? "" : nothing}
                  data-watch-inaccessible=${row.inaccessible ? "" : nothing}
                  class="flex items-center gap-2 py-1"
                >
                  <span class="min-w-0 flex-1 truncate text-sm text-foreground">
                    ${row.title}
                    ${row.subtree
                      ? html`<span class="ml-2 text-xs text-muted-foreground"
                          >${strings.watchingSubtree}</span
                        >`
                      : nothing}
                    ${row.inaccessible
                      ? html`<span class="ml-2 text-xs text-destructive"
                          >${strings.watchingInaccessible}</span
                        >`
                      : nothing}
                  </span>
                  <button
                    type="button"
                    data-watch-stop=""
                    class=${toastAction}
                    @click=${() =>
                      void callUi(context, WATCH_TOOL, {
                        cardId: row.cardId,
                        watching: false,
                      }).then(() =>
                        this.querySelector<HTMLElement>("[data-watching-heading]")?.focus(),
                      )}
                  >
                    ${strings.unwatch}
                  </button>
                </li>`,
            )}
          </ul>`
        : html`<p class="mt-2 text-sm text-muted-foreground">${strings.watchingEmpty}</p>`}
    </section>`;
  }

  private pushRow(): TemplateResult | typeof nothing {
    const strings = this.strings;
    switch (this.push) {
      case "unavailable":
        return html`<span class="text-muted-foreground">${strings.pushUnavailable}</span>`;
      case "denied":
        return html`<span class="text-muted-foreground">${strings.pushDenied}</span>`;
      case "on":
        return html`<span class="text-foreground">${strings.pushOn}</span>
          <button type="button" class=${textButton()} @click=${this.disablePush}>
            ${strings.pushDisable}
          </button>`;
      case "off":
        return html`<button
          type="button"
          class=${textButton("primary")}
          data-push-enable=""
          @click=${this.enablePush}
        >
          ${strings.pushEnable}
        </button>`;
      default:
        return nothing;
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const tree = this.tree?.value;
    if (!tree) return nothing;
    const strings = this.strings;
    const role = this.rootRole?.value;
    const content = html`<h2 id=${this.titleId} class="text-lg font-semibold text-foreground">
        ${strings.notificationSettingsTitle}
      </h2>
      <div data-sheet="notifications" class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
        ${this.failure
          ? html`<p role="alert" class="text-sm text-destructive">${this.failure}</p>`
          : nothing}
        <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
          ${this.status}
        </p>
        ${this.section("user", false)}
        ${role === undefined || role === "owner"
          ? this.section("workspace", role === undefined)
          : nothing}
        ${this.preferences()} ${this.watching(tree)}
        <section aria-label=${strings.pushHeading} data-section="push">
          <h3 class="text-sm font-semibold text-foreground">${strings.pushHeading}</h3>
          <div class="mt-2 flex items-center gap-3 text-sm">${this.pushRow()}</div>
        </section>
      </div>
      <div class="flex justify-end">
        <button type="button" class=${textButton()} @click=${this.close}>${strings.close}</button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.titleId}
      .panelClass=${"flex max-h-[85vh] !max-w-2xl flex-col gap-4 overflow-hidden"}
      .onDismiss=${this.close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}

/** One list of notification channels of a target, read when it connects. */
export class LitChannelSection extends ShellElement {
  static override properties: PropertyDeclarations = {
    api: { attribute: false },
    target: { attribute: false },
    connectors: { attribute: false },
    strings: { attribute: false },
    heading: { attribute: false },
    hint: { attribute: false },
    empty: { attribute: false },
    optional: { attribute: false },
    channels: { state: true },
    hidden: { state: true },
    editing: { state: true },
  };

  declare api: NotificationsApi;
  declare target: ChannelTarget;
  declare connectors: readonly Connector[];
  declare strings: ShellStrings;
  declare heading: string;
  declare hint: string | undefined;
  declare empty: string;
  declare optional: boolean;
  declare channels: readonly Channel[];
  declare hidden: boolean;
  declare editing: string | null;
  onList: ((channels: readonly Channel[]) => void) | undefined;
  onStatus: ((status: string) => void) | undefined;
  onFailure: ((error: unknown) => void) | undefined;
  private alive = false;

  constructor() {
    super();
    this.optional = false;
    this.channels = [];
    this.hidden = false;
    this.editing = null;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.alive) return;
    this.alive = true;
    this.reload();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.alive = false;
  }

  private readonly failed = (error: unknown) => {
    this.onFailure?.(error);
  };

  private readonly reload = () =>
    void this.api.channels(this.target).then(
      (list) => {
        if (!this.alive) return;
        this.channels = list;
        this.onList?.(list);
      },
      (error: unknown) => {
        if (!this.alive) return;
        if (this.optional && channelsRefused(error)) this.hidden = true;
        else this.failed(error);
      },
    );

  private readonly edited = (saved: Channel | null) => {
    this.editing = null;
    if (!saved) return;
    this.onStatus?.(fill(this.strings.channelSaved, { title: saved.title }));
    this.reload();
  };

  protected override render(): TemplateResult | typeof nothing {
    if (this.hidden) return nothing;
    const strings = this.strings;
    const { api, target } = this;
    const choices = addableConnectors(this.connectors, target);
    const name = target === "user" ? "channels" : "workspace-channels";
    return html`<section aria-label=${this.heading} data-section=${name}>
      <h3 class="text-sm font-semibold text-foreground">${this.heading}</h3>
      ${this.hint ? html`<p class="mt-1 text-xs text-muted-foreground">${this.hint}</p>` : nothing}
      ${this.channels.length > 0
        ? html`<ul class="mt-2 flex flex-col gap-1">
            ${repeat(
              this.channels,
              (channel) => channel.id,
              (channel) =>
                html`<li
                  aria-label=${channel.title}
                  data-channel=${channel.id}
                  data-channel-kind=${channel.kind}
                  data-channel-off=${channel.enabled ? nothing : ""}
                  class="flex flex-col gap-1 py-1"
                >
                  <div class="flex items-center gap-2">
                    <span class="min-w-0 flex-1 truncate text-sm text-foreground">
                      ${channel.title}
                      <span class="ml-2 text-xs text-muted-foreground">${channel.kind}</span>
                      ${channel.enabled
                        ? nothing
                        : html`<span class="ml-2 text-xs text-muted-foreground"
                            >${strings.channelOff}</span
                          >`}
                    </span>
                    <button
                      type="button"
                      data-channel-edit=""
                      aria-expanded=${this.editing === channel.id ? "true" : "false"}
                      class=${toastAction}
                      @click=${() => {
                        this.editing = this.editing === channel.id ? null : channel.id;
                      }}
                    >
                      ${strings.editChannel}
                    </button>
                    <button
                      type="button"
                      class=${toastAction}
                      @click=${() =>
                        void api
                          .testChannel(target, channel.id)
                          .then(
                            () => this.onStatus?.(fill(strings.testSent, { title: channel.title })),
                            this.failed,
                          )}
                    >
                      ${strings.testChannel}
                    </button>
                    <button
                      type="button"
                      class=${toastAction}
                      @click=${() =>
                        void api.removeChannel(target, channel.id).then(this.reload, this.failed)}
                    >
                      ${strings.removeChannel}
                    </button>
                  </div>
                  ${this.editing === channel.id
                    ? html`<chlorofil-lit-edit-channel
                        .api=${api}
                        .target=${target}
                        .channel=${channel}
                        .connector=${this.connectors.find((c) => c.kind === channel.kind)}
                        .strings=${strings}
                        .onDone=${this.edited}
                        .onFailure=${this.failed}
                      ></chlorofil-lit-edit-channel>`
                    : nothing}
                </li>`,
            )}
          </ul>`
        : html`<p class="mt-2 text-sm text-muted-foreground">${this.empty}</p>`}
      ${choices.length > 0
        ? html`<chlorofil-lit-add-channel
            .api=${api}
            .target=${target}
            .choices=${choices}
            .strings=${strings}
            .onAdded=${this.reload}
            .onFailure=${this.failed}
          ></chlorofil-lit-add-channel>`
        : nothing}
    </section>`;
  }
}

/** A listed channel's edit form (`data-edit-channel`). */
export class LitEditChannel extends ShellElement {
  static override properties: PropertyDeclarations = {
    api: { attribute: false },
    target: { attribute: false },
    channel: { attribute: false },
    connector: { attribute: false },
    strings: { attribute: false },
    values: { state: true },
    title: { state: true },
    enabled: { state: true },
    tried: { state: true },
  };

  declare api: NotificationsApi;
  declare target: ChannelTarget;
  declare channel: Channel;
  declare connector: Connector | undefined;
  declare strings: ShellStrings;
  declare values: ChannelFormValues;
  declare title: string;
  declare enabled: boolean;
  declare tried: boolean;
  onDone: ((saved: Channel | null) => void) | undefined;
  onFailure: ((error: unknown) => void) | undefined;
  private fields: ChannelField[] = [];
  private started = false;

  override connectedCallback(): void {
    if (!this.started) {
      this.started = true;
      const form = this.form();
      this.fields = form ? channelEditFields(form) : [];
      this.values = channelValues(this.fields, this.channel.config);
      this.title = this.channel.title;
      this.enabled = this.channel.enabled;
      this.tried = false;
    }
    super.connectedCallback();
  }

  private form(): Connector | undefined {
    return this.connector?.connect === "form" ? this.connector : undefined;
  }

  private readonly submit = (event: Event) => {
    event.preventDefault();
    const form = this.form();
    this.tried = true;
    const errors = form ? channelEditErrors(form, this.fields, this.values) : {};
    if (Object.keys(errors).length > 0) return;
    const name = this.title.trim();
    void this.api
      .updateChannel(this.target, this.channel.id, {
        ...(name ? { title: name } : {}),
        enabled: this.enabled,
        ...(form ? { config: channelConfig(this.fields, this.values) } : {}),
      })
      .then(
        (saved) => this.onDone?.(saved),
        (error: unknown) => this.onFailure?.(error),
      );
  };

  protected override render(): TemplateResult {
    const strings = this.strings;
    const form = this.form();
    const errors = form ? channelEditErrors(form, this.fields, this.values) : {};
    const secrets = new Set(form?.secretFields ?? []);
    return html`<form
      novalidate
      data-edit-channel=${this.channel.id}
      class="flex flex-col gap-2 rounded-md border border-border p-3"
      @submit=${this.submit}
    >
      <label class="flex flex-col gap-1 text-xs text-muted-foreground">
        ${strings.channelName}
        <input
          class=${fieldInput}
          .value=${live(this.title)}
          maxlength="100"
          @input=${(event: Event) => {
            this.title = inputValue(event);
          }}
        />
      </label>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          class=${fieldCheckbox}
          data-channel-enabled=""
          .checked=${live(this.enabled)}
          @change=${(event: Event) => {
            this.enabled = inputChecked(event);
          }}
        />
        ${strings.channelEnabled}
      </label>
      ${this.fields.map((field) =>
        channelFieldInput(
          field,
          this.values[field.name],
          this.tried ? errors[field.name] : undefined,
          strings,
          (value) => {
            this.values = { ...this.values, [field.name]: value };
          },
          secrets.has(field.name) ? strings.secretKept : undefined,
        ),
      )}
      <div class="flex gap-2">
        <button type="submit" class=${textButton("primary")} data-channel-save="">
          ${strings.saveChannel}
        </button>
        <button type="button" class=${textButton()} @click=${() => this.onDone?.(null)}>
          ${strings.cancelEdit}
        </button>
      </div>
    </form>`;
  }
}

/** Add a channel (`data-add-channel`): the connector, then its form or Connect (`data-connect`). */
export class LitAddChannel extends ShellElement {
  static override properties: PropertyDeclarations = {
    api: { attribute: false },
    target: { attribute: false },
    choices: { attribute: false },
    strings: { attribute: false },
    kind: { state: true },
    values: { state: true },
    title: { state: true },
    tried: { state: true },
  };

  declare api: NotificationsApi;
  declare target: ChannelTarget;
  declare choices: readonly Connector[];
  declare strings: ShellStrings;
  declare kind: string;
  declare values: ChannelFormValues;
  declare title: string;
  declare tried: boolean;
  onAdded: (() => void) | undefined;
  onFailure: ((error: unknown) => void) | undefined;
  private readonly kindId = `${uniqueId()}-kind`;

  constructor() {
    super();
    this.kind = "";
    this.values = {};
    this.title = "";
    this.tried = false;
  }

  private connector(): Connector | undefined {
    return this.choices.find((c) => c.kind === this.kind) ?? this.choices[0];
  }

  private readonly submit = (event: Event) => {
    event.preventDefault();
    const chosen = this.connector();
    this.tried = true;
    if (!chosen) return;
    const fields = channelFields(chosen);
    if (Object.keys(channelErrors(chosen, fields, this.values)).length > 0) return;
    const name = this.title.trim();
    void this.api
      .addChannel(this.target, {
        kind: chosen.kind,
        ...(name ? { title: name } : {}),
        config: channelConfig(fields, this.values),
      })
      .then(
        () => {
          this.values = {};
          this.title = "";
          this.tried = false;
          this.onAdded?.();
        },
        (error: unknown) => this.onFailure?.(error),
      );
  };

  private readonly connect = () => {
    const chosen = this.connector();
    if (!chosen) return;
    void this.api.connect(this.target, chosen.kind, channelsReturnUrl()).then(
      (url) => {
        location.assign(url);
      },
      (error: unknown) => this.onFailure?.(error),
    );
  };

  protected override render(): TemplateResult | typeof nothing {
    const connector = this.connector();
    if (!connector) return nothing;
    const strings = this.strings;
    const fields = channelFields(connector);
    const errors = channelErrors(connector, fields, this.values);
    const body =
      connector.connect === "oauth"
        ? html`<div>
            <button
              type="button"
              class=${textButton("primary")}
              data-connect=${connector.kind}
              @click=${this.connect}
            >
              ${fill(strings.connectChannel, { title: connector.title })}
            </button>
          </div>`
        : html`<form novalidate class="flex flex-col gap-2" @submit=${this.submit}>
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              ${strings.channelName}
              <input
                class=${fieldInput}
                .value=${live(this.title)}
                maxlength="100"
                placeholder=${connector.title}
                @input=${(event: Event) => {
                  this.title = inputValue(event);
                }}
              />
            </label>
            ${repeat(
              fields,
              (field) => `${connector.kind}:${field.name}`,
              (field) =>
                channelFieldInput(
                  field,
                  this.values[field.name],
                  this.tried ? errors[field.name] : undefined,
                  strings,
                  (value) => {
                    this.values = { ...this.values, [field.name]: value };
                  },
                ),
            )}
            <div>
              <button type="submit" class=${textButton("primary")}>${strings.addChannel}</button>
            </div>
          </form>`;
    return html`<div
      data-add-channel=""
      class="mt-3 flex flex-col gap-2 rounded-md border border-border p-3"
    >
      <label for=${this.kindId} class="text-xs text-muted-foreground">${strings.channelKind}</label>
      <select
        id=${this.kindId}
        class=${fieldSelect}
        @change=${(event: Event) => {
          this.kind = inputValue(event);
          this.values = {};
          this.tried = false;
        }}
      >
        ${this.choices.map(
          (choice) =>
            html`<option value=${choice.kind} .selected=${live(choice.kind === connector.kind)}>
              ${choice.title}
            </option>`,
        )}
      </select>
      ${body}
    </div>`;
  }
}
