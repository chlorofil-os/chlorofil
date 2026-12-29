/**
 * The Notifications settings sheet (spec 05-shell §5) and its parts: a channel list and the forms
 * that edit and add a channel. The workspace's channels show for an owner of the root, or below L4
 * (no roles) while the backend lists them.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import { type Channel, type Connector, preferenceKinds, preferenceOf } from "@/core/notifications";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect, toastAction } from "@/shell-common/classes";
import {
  type AddChannelController,
  type ChannelFormSnapshot,
  type ChannelSectionController,
  type ChannelSectionSnapshot,
  createAddChannel,
  createChannelSection,
  createEditChannel,
  type EditChannelController,
} from "@/shell-common/channelsController";
import { type ChannelField, kindLabel } from "@/shell-common/notifications";
import {
  createNotificationSettingsController,
  createWatchingController,
  DIGESTS,
  type NotificationSettingsController,
  type NotificationSettingsSnapshot,
  type QuietChange,
  type WatchingController,
} from "@/shell-common/notificationSettingsController";
import { fill, type ShellStrings } from "@/shell-common/strings";
import type { WatchRow } from "@/shell-common/watches";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

/**
 * One generated input of a channel form: a checkbox, a select (an enum) or a typed input with its
 * label, description and error.
 */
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
  };

  declare shell: LitShell;
  declare api: NotificationsApi;
  declare seenKinds: readonly string[] | undefined;
  onClose: (() => void) | undefined;
  private settings: NotificationSettingsController | undefined;
  private view: ControllerState<NotificationSettingsSnapshot> | undefined;
  private watched: WatchingController | undefined;
  private watchRows: ControllerState<readonly WatchRow[]> | undefined;
  private readonly titleId = uniqueId();

  override connectedCallback(): void {
    if (!this.settings) {
      const { context } = this.shell;
      this.settings = createNotificationSettingsController(context, this.api);
      this.view = new ControllerState(this, this.settings);
      new ControllerStart(this, this.settings);
      this.watched = createWatchingController(context, this.api);
      this.watchRows = new ControllerState(this, this.watched);
      new ControllerStart(this, this.watched);
    }
    super.connectedCallback();
  }

  private get strings(): ShellStrings {
    return this.shell.context.config.strings;
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private section(
    settings: NotificationSettingsController,
    target: ChannelTarget,
    optional: boolean,
  ): TemplateResult {
    const strings = this.strings;
    const user = target === "user";
    return html`<chlorofil-lit-channel-section
      .api=${this.api}
      .target=${target}
      .connectors=${settings.connectors}
      .strings=${strings}
      .heading=${user ? strings.channelsHeading : strings.workspaceChannelsHeading}
      .hint=${user ? undefined : strings.workspaceChannelsHint}
      .empty=${user ? strings.channelsEmpty : strings.workspaceChannelsEmpty}
      .optional=${optional}
      .onList=${user ? settings.setChannels : undefined}
      .onStatus=${settings.setStatus}
      .onFailure=${settings.fail}
    ></chlorofil-lit-channel-section>`;
  }

  private preferences(
    settings: NotificationSettingsController,
    { prefs, columns }: NotificationSettingsSnapshot,
  ): TemplateResult {
    const strings = this.strings;
    const kinds = preferenceKinds(prefs, this.seenKinds ?? []);
    const quiet = (key: keyof QuietChange) => (event: Event) => {
      settings.setQuiet({ [key]: inputValue(event) });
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
                    ${kindLabel(strings, kind)}
                  </th>
                  ${columns.map(
                    (column) =>
                      html`<td class="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          class=${fieldCheckbox}
                          data-pref-channel=${column.id}
                          aria-label=${`${kindLabel(strings, kind)} · ${column.title}`}
                          .checked=${live(preferenceOf(prefs, kind, column.id) === "on")}
                          @change=${(event: Event) => {
                            settings.setPreference(kind, column.id, inputChecked(event));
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
              settings.setDigest(inputValue(event));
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
              placeholder=${settings.zone}
              @input=${quiet("tz")}
            />
          </label>
        </fieldset>
        <button
          type="button"
          class=${textButton("primary")}
          data-save-preferences=""
          @click=${settings.savePrefs}
        >
          ${strings.savePreferences}
        </button>
      </div>
    </section>`;
  }

  private watching(watched: WatchingController, rows: readonly WatchRow[]): TemplateResult {
    const strings = this.strings;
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
                      void watched
                        .stopWatching(row.cardId)
                        .then(() =>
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

  private pushRow(
    settings: NotificationSettingsController,
    push: NotificationSettingsSnapshot["push"],
  ): TemplateResult | typeof nothing {
    const strings = this.strings;
    switch (push) {
      case "unavailable":
        return html`<span class="text-muted-foreground">${strings.pushUnavailable}</span>`;
      case "denied":
        return html`<span class="text-muted-foreground">${strings.pushDenied}</span>`;
      case "on":
        return html`<span class="text-foreground">${strings.pushOn}</span>
          <button type="button" class=${textButton()} @click=${settings.disablePush}>
            ${strings.pushDisable}
          </button>`;
      case "off":
        return html`<button
          type="button"
          class=${textButton("primary")}
          data-push-enable=""
          @click=${settings.enablePush}
        >
          ${strings.pushEnable}
        </button>`;
      default:
        return nothing;
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const { settings, watched } = this;
    const view = this.view?.value;
    if (!settings || !view || !watched) return nothing;
    const strings = this.strings;
    const { rootRole: role, failure, status, push } = view;
    const content = html`<h2 id=${this.titleId} class="text-lg font-semibold text-foreground">
        ${strings.notificationSettingsTitle}
      </h2>
      <div data-sheet="notifications" class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
        ${failure ? html`<p role="alert" class="text-sm text-destructive">${failure}</p>` : nothing}
        <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
          ${status}
        </p>
        ${this.section(settings, "user", false)}
        ${role === undefined || role === "owner"
          ? this.section(settings, "workspace", role === undefined)
          : nothing}
        ${this.preferences(settings, view)} ${this.watching(watched, this.watchRows?.value ?? [])}
        <section aria-label=${strings.pushHeading} data-section="push">
          <h3 class="text-sm font-semibold text-foreground">${strings.pushHeading}</h3>
          <div class="mt-2 flex items-center gap-3 text-sm">${this.pushRow(settings, push)}</div>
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

/**
 * One list of notification channels of a target: each row with Edit, Send test and Remove, then
 * Add. `optional`: a list refused for access hides the section.
 */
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
  };

  declare api: NotificationsApi;
  declare target: ChannelTarget;
  declare connectors: readonly Connector[];
  declare strings: ShellStrings;
  declare heading: string;
  declare hint: string | undefined;
  declare empty: string;
  declare optional: boolean;
  onList: ((channels: readonly Channel[]) => void) | undefined;
  onStatus: ((status: string) => void) | undefined;
  onFailure: ((error: unknown) => void) | undefined;
  private controller: ChannelSectionController | undefined;
  private view: ControllerState<ChannelSectionSnapshot> | undefined;

  constructor() {
    super();
    this.optional = false;
  }

  override connectedCallback(): void {
    if (!this.controller) {
      const { api, target, connectors, strings, optional } = this;
      this.controller = createChannelSection({
        api,
        target,
        connectors,
        strings,
        optional,
        onList: (list) => this.onList?.(list),
        onStatus: (status) => this.onStatus?.(status),
        onFailure: this.failed,
      });
      this.view = new ControllerState(this, this.controller);
      new ControllerStart(this, this.controller);
    }
    super.connectedCallback();
  }

  private readonly failed = (error: unknown) => {
    this.onFailure?.(error);
  };

  protected override render(): TemplateResult | typeof nothing {
    const { api, target, strings, controller } = this;
    const view = this.view?.value;
    if (!controller || !view || view.hidden) return nothing;
    const { channels, editing } = view;
    const { choices } = controller;
    const name = target === "user" ? "channels" : "workspace-channels";
    return html`<section aria-label=${this.heading} data-section=${name}>
      <h3 class="text-sm font-semibold text-foreground">${this.heading}</h3>
      ${this.hint ? html`<p class="mt-1 text-xs text-muted-foreground">${this.hint}</p>` : nothing}
      ${channels.length > 0
        ? html`<ul class="mt-2 flex flex-col gap-1">
            ${repeat(
              channels,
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
                      aria-expanded=${editing === channel.id ? "true" : "false"}
                      class=${toastAction}
                      @click=${() => {
                        controller.toggleEdit(channel);
                      }}
                    >
                      ${strings.editChannel}
                    </button>
                    <button
                      type="button"
                      class=${toastAction}
                      @click=${() => {
                        controller.test(channel);
                      }}
                    >
                      ${strings.testChannel}
                    </button>
                    <button
                      type="button"
                      class=${toastAction}
                      @click=${() => {
                        controller.remove(channel);
                      }}
                    >
                      ${strings.removeChannel}
                    </button>
                  </div>
                  ${editing === channel.id
                    ? html`<chlorofil-lit-edit-channel
                        .api=${api}
                        .target=${target}
                        .channel=${channel}
                        .connector=${controller.connectorOf(channel)}
                        .strings=${strings}
                        .onDone=${controller.edited}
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
            .onAdded=${controller.reload}
            .onFailure=${this.failed}
          ></chlorofil-lit-add-channel>`
        : nothing}
    </section>`;
  }
}

/**
 * A channel's edit form: its title, Deliver to this channel and, for a `form` connector, its config
 * fields; a secret field shows empty and is sent only when typed.
 */
export class LitEditChannel extends ShellElement {
  static override properties: PropertyDeclarations = {
    api: { attribute: false },
    target: { attribute: false },
    channel: { attribute: false },
    connector: { attribute: false },
    strings: { attribute: false },
  };

  declare api: NotificationsApi;
  declare target: ChannelTarget;
  declare channel: Channel;
  declare connector: Connector | undefined;
  declare strings: ShellStrings;
  onDone: ((saved: Channel | null) => void) | undefined;
  onFailure: ((error: unknown) => void) | undefined;
  private form: EditChannelController | undefined;
  private view: ControllerState<ChannelFormSnapshot> | undefined;

  override connectedCallback(): void {
    if (!this.form) {
      const { api, target, channel, connector } = this;
      this.form = createEditChannel({
        api,
        target,
        channel,
        connector,
        onDone: (saved) => this.onDone?.(saved),
        onFailure: (error) => this.onFailure?.(error),
      });
      this.view = new ControllerState(this, this.form);
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const { strings, form } = this;
    const view = this.view?.value;
    if (!form || !view) return nothing;
    return html`<form
      novalidate
      data-edit-channel=${this.channel.id}
      class="flex flex-col gap-2 rounded-md border border-border p-3"
      @submit=${(event: Event) => {
        event.preventDefault();
        form.submit();
      }}
    >
      <label class="flex flex-col gap-1 text-xs text-muted-foreground">
        ${strings.channelName}
        <input
          class=${fieldInput}
          .value=${live(view.title)}
          maxlength="100"
          @input=${(event: Event) => {
            form.setTitle(inputValue(event));
          }}
        />
      </label>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          class=${fieldCheckbox}
          data-channel-enabled=""
          .checked=${live(view.enabled)}
          @change=${(event: Event) => {
            form.setEnabled(inputChecked(event));
          }}
        />
        ${strings.channelEnabled}
      </label>
      ${view.fields.map((field) =>
        channelFieldInput(
          field,
          view.values[field.name],
          view.errors[field.name],
          strings,
          (value) => {
            form.setValue(field.name, value);
          },
          form.secrets.has(field.name) ? strings.secretKept : undefined,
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

/**
 * Adds a channel: the connector, then its generated form, or Connect for an OAuth connector (the
 * browser goes to the backend's flow).
 */
export class LitAddChannel extends ShellElement {
  static override properties: PropertyDeclarations = {
    api: { attribute: false },
    target: { attribute: false },
    choices: { attribute: false },
    strings: { attribute: false },
  };

  declare api: NotificationsApi;
  declare target: ChannelTarget;
  declare choices: readonly Connector[];
  declare strings: ShellStrings;
  onAdded: (() => void) | undefined;
  onFailure: ((error: unknown) => void) | undefined;
  private form: AddChannelController | undefined;
  private view: ControllerState<ChannelFormSnapshot> | undefined;
  private readonly kindId = `${uniqueId()}-kind`;

  override connectedCallback(): void {
    if (!this.form) {
      const { api, target, choices } = this;
      this.form = createAddChannel({
        api,
        target,
        choices,
        onAdded: () => this.onAdded?.(),
        onFailure: (error) => this.onFailure?.(error),
      });
      this.view = new ControllerState(this, this.form);
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const { strings, form } = this;
    const view = this.view?.value;
    const connector = view?.connector;
    if (!form || !connector) return nothing;
    const body =
      connector.connect === "oauth"
        ? html`<div>
            <button
              type="button"
              class=${textButton("primary")}
              data-connect=${connector.kind}
              @click=${form.connect}
            >
              ${fill(strings.connectChannel, { title: connector.title })}
            </button>
          </div>`
        : html`<form
            novalidate
            class="flex flex-col gap-2"
            @submit=${(event: Event) => {
              event.preventDefault();
              form.submit();
            }}
          >
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              ${strings.channelName}
              <input
                class=${fieldInput}
                .value=${live(view.title)}
                maxlength="100"
                placeholder=${connector.title}
                @input=${(event: Event) => {
                  form.setTitle(inputValue(event));
                }}
              />
            </label>
            ${repeat(
              view.fields,
              (field) => `${connector.kind}:${field.name}`,
              (field) =>
                channelFieldInput(
                  field,
                  view.values[field.name],
                  view.errors[field.name],
                  strings,
                  (value) => {
                    form.setValue(field.name, value);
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
          form.chooseKind(inputValue(event));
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
