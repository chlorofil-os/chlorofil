import { useId, useMemo, useRef, useState } from "react";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import { type Channel, type Connector, preferenceKinds, preferenceOf } from "@/core/notifications";
import { Button, Modal } from "@/components/ui";
import { useControllerSnapshot, useControllerStart } from "@/bindings/react";
import { cn } from "@/lib/cn";
import {
  createAddChannel,
  createChannelSection,
  createEditChannel,
} from "@/shell-common/channelsController";
import { fieldCheckbox, fieldInput, fieldSelect, toastAction } from "@/shell-common/classes";
import type { ShellContext } from "@/shell-common/controller";
import { type ChannelField, kindLabel } from "@/shell-common/notifications";
import {
  createNotificationSettingsController,
  createWatchingController,
  DIGESTS,
} from "@/shell-common/notificationSettingsController";
import { fill, type ShellStrings } from "@/shell-common/strings";

/**
 * The Notifications settings (spec 05-shell §5, decision 126; notificationSettingsController.ts):
 * the user's channels; the workspace's, for an owner of the root, or below L4 (no roles) while the
 * backend lists them; the preferences matrix, the digest and quiet hours; the watched cards; push
 * on this device (the permission prompt only on the button). Failures show in the dialog.
 */
export function NotificationSettings({
  shell,
  api,
  seenKinds,
  onClose,
}: {
  shell: ShellContext;
  api: NotificationsApi;
  /** Kinds the inbox holds, as extra matrix rows. */
  seenKinds: readonly string[];
  onClose: () => void;
}) {
  const { strings } = shell.config;
  const settings = useMemo(() => createNotificationSettingsController(shell, api), [shell, api]);
  useControllerStart(settings);
  const { rootRole, status, failure, prefs, columns, push } = useControllerSnapshot(settings);
  const kinds = preferenceKinds(prefs, seenKinds);

  return (
    <Modal
      open
      onDismiss={onClose}
      title={strings.notificationSettingsTitle}
      className="flex max-h-[85vh] !max-w-2xl flex-col gap-4 overflow-hidden"
    >
      <div
        data-sheet="notifications"
        className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto"
      >
        {failure ? (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        ) : null}
        <p aria-live="polite" data-settings-status="" className="text-sm text-muted-foreground">
          {status}
        </p>

        <ChannelSection
          api={api}
          target="user"
          connectors={settings.connectors}
          strings={strings}
          heading={strings.channelsHeading}
          empty={strings.channelsEmpty}
          onList={settings.setChannels}
          onStatus={settings.setStatus}
          onFailure={settings.fail}
        />

        {rootRole === undefined || rootRole === "owner" ? (
          <ChannelSection
            api={api}
            target="workspace"
            connectors={settings.connectors}
            strings={strings}
            heading={strings.workspaceChannelsHeading}
            hint={strings.workspaceChannelsHint}
            empty={strings.workspaceChannelsEmpty}
            optional={rootRole === undefined}
            onStatus={settings.setStatus}
            onFailure={settings.fail}
          />
        ) : null}

        <section aria-label={strings.preferencesHeading} data-section="preferences">
          <h3 className="text-sm font-semibold text-foreground">{strings.preferencesHeading}</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th />
                  {columns.map((c) => (
                    <th
                      key={c.id}
                      scope="col"
                      className="px-2 py-1 text-xs font-medium text-muted-foreground"
                    >
                      {c.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kinds.map((kind) => (
                  <tr key={kind} data-pref-kind={kind}>
                    <th scope="row" className="py-1 pr-2 text-left font-normal text-foreground">
                      {kindLabel(strings, kind)}
                    </th>
                    {columns.map((c) => (
                      <td key={c.id} className="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          className={fieldCheckbox}
                          data-pref-channel={c.id}
                          aria-label={`${kindLabel(strings, kind)} · ${c.title}`}
                          checked={preferenceOf(prefs, kind, c.id) === "on"}
                          onChange={(event) =>
                            settings.setPreference(kind, c.id, event.target.checked)
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {strings.digestLabel}
              <select
                className={fieldSelect}
                value={prefs.digest}
                onChange={(event) => settings.setDigest(event.target.value)}
              >
                {DIGESTS.map((d) => (
                  <option key={d} value={d}>
                    {strings.digestOptions[d]}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="flex items-end gap-2">
              <legend className="text-xs text-muted-foreground">{strings.quietHours}</legend>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietFrom}
                <input
                  type="time"
                  className={fieldInput}
                  value={prefs.quietHours?.start ?? ""}
                  onChange={(event) => settings.setQuiet({ start: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietTo}
                <input
                  type="time"
                  className={fieldInput}
                  value={prefs.quietHours?.end ?? ""}
                  onChange={(event) => settings.setQuiet({ end: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietZone}
                <input
                  className={cn(fieldInput, "w-40")}
                  value={prefs.quietHours?.tz ?? ""}
                  placeholder={settings.zone}
                  onChange={(event) => settings.setQuiet({ tz: event.target.value })}
                />
              </label>
            </fieldset>
            <Button variant="primary" data-save-preferences="" onClick={settings.savePrefs}>
              {strings.savePreferences}
            </Button>
          </div>
        </section>

        <Watching shell={shell} api={api} />

        <section aria-label={strings.pushHeading} data-section="push">
          <h3 className="text-sm font-semibold text-foreground">{strings.pushHeading}</h3>
          <div className="mt-2 flex items-center gap-3 text-sm">
            {push === "unavailable" ? (
              <span className="text-muted-foreground">{strings.pushUnavailable}</span>
            ) : push === "denied" ? (
              <span className="text-muted-foreground">{strings.pushDenied}</span>
            ) : push === "on" ? (
              <>
                <span className="text-foreground">{strings.pushOn}</span>
                <Button onClick={settings.disablePush}>{strings.pushDisable}</Button>
              </>
            ) : push === "off" ? (
              <Button variant="primary" data-push-enable="" onClick={settings.enablePush}>
                {strings.pushEnable}
              </Button>
            ) : null}
          </div>
        </section>
      </div>
      <div className="flex justify-end">
        <Button onClick={onClose}>{strings.close}</Button>
      </div>
    </Modal>
  );
}

/**
 * One list of channels of `target` (channelsController.ts): each with Edit, Send test and Remove,
 * then Add. `optional`: a list refused for access hides the section instead of reporting a failure.
 */
function ChannelSection({
  api,
  target,
  connectors,
  strings,
  heading,
  hint,
  empty,
  optional = false,
  onList,
  onStatus,
  onFailure,
}: {
  api: NotificationsApi;
  target: ChannelTarget;
  connectors: readonly Connector[];
  strings: ShellStrings;
  heading: string;
  hint?: string;
  empty: string;
  optional?: boolean;
  onList?: (channels: readonly Channel[]) => void;
  onStatus: (status: string) => void;
  onFailure: (error: unknown) => void;
}) {
  const section = useMemo(
    () =>
      createChannelSection({
        api,
        strings,
        target,
        connectors,
        optional,
        onList,
        onStatus,
        onFailure,
      }),
    [api, strings, target, connectors, optional, onList, onStatus, onFailure],
  );
  useControllerStart(section);
  const { channels, hidden, editing } = useControllerSnapshot(section);

  if (hidden) return null;
  return (
    <section
      aria-label={heading}
      data-section={target === "user" ? "channels" : "workspace-channels"}
    >
      <h3 className="text-sm font-semibold text-foreground">{heading}</h3>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      {channels.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {channels.map((channel) => (
            <li
              key={channel.id}
              aria-label={channel.title}
              data-channel={channel.id}
              data-channel-kind={channel.kind}
              data-channel-off={channel.enabled ? undefined : ""}
              className="flex flex-col gap-1 py-1"
            >
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                  {channel.title}
                  <span className="ml-2 text-xs text-muted-foreground">{channel.kind}</span>
                  {channel.enabled ? null : (
                    <span className="ml-2 text-xs text-muted-foreground">{strings.channelOff}</span>
                  )}
                </span>
                <button
                  type="button"
                  data-channel-edit=""
                  aria-expanded={editing === channel.id}
                  className={toastAction}
                  onClick={() => section.toggleEdit(channel)}
                >
                  {strings.editChannel}
                </button>
                <button type="button" className={toastAction} onClick={() => section.test(channel)}>
                  {strings.testChannel}
                </button>
                <button
                  type="button"
                  className={toastAction}
                  onClick={() => section.remove(channel)}
                >
                  {strings.removeChannel}
                </button>
              </div>
              {editing === channel.id ? (
                <EditChannel
                  api={api}
                  target={target}
                  channel={channel}
                  connector={section.connectorOf(channel)}
                  strings={strings}
                  onDone={section.edited}
                  onFailure={onFailure}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {section.choices.length > 0 ? (
        <AddChannel
          api={api}
          target={target}
          choices={section.choices}
          strings={strings}
          onAdded={section.reload}
          onFailure={onFailure}
        />
      ) : null}
    </section>
  );
}

/**
 * A channel's edit form: its title, Deliver to this channel and, for a `form` connector, its config
 * fields; a secret field shows empty (`secretKept`) and is sent only when typed.
 */
function EditChannel({
  api,
  target,
  channel,
  connector,
  strings,
  onDone,
  onFailure,
}: {
  api: NotificationsApi;
  target: ChannelTarget;
  channel: Channel;
  connector: Connector | undefined;
  strings: ShellStrings;
  onDone: (saved: Channel | null) => void;
  onFailure: (error: unknown) => void;
}) {
  const [form] = useState(() =>
    createEditChannel({ api, target, channel, connector, onDone, onFailure }),
  );
  const { title, enabled, fields, values, errors } = useControllerSnapshot(form);
  return (
    <form
      noValidate
      data-edit-channel={channel.id}
      onSubmit={(event) => {
        event.preventDefault();
        form.submit();
      }}
      className="flex flex-col gap-2 rounded-md border border-border p-3"
    >
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {strings.channelName}
        <input
          className={fieldInput}
          value={title}
          maxLength={100}
          onChange={(event) => form.setTitle(event.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          className={fieldCheckbox}
          data-channel-enabled=""
          checked={enabled}
          onChange={(event) => form.setEnabled(event.target.checked)}
        />
        {strings.channelEnabled}
      </label>
      {fields.map((field) => (
        <FieldInput
          key={field.name}
          field={field}
          value={values[field.name]}
          error={errors[field.name]}
          strings={strings}
          {...(form.secrets.has(field.name) ? { placeholder: strings.secretKept } : {})}
          onChange={(value) => form.setValue(field.name, value)}
        />
      ))}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" data-channel-save="">
          {strings.saveChannel}
        </Button>
        <Button onClick={() => onDone(null)}>{strings.cancelEdit}</Button>
      </div>
    </form>
  );
}

/**
 * Add a channel: the connector, then its generated form, or Connect for an OAuth connector (the
 * browser goes to the backend's flow and returns to `#/settings/channels`).
 */
function AddChannel({
  api,
  target,
  choices,
  strings,
  onAdded,
  onFailure,
}: {
  api: NotificationsApi;
  target: ChannelTarget;
  choices: readonly Connector[];
  strings: ShellStrings;
  onAdded: () => void;
  onFailure: (error: unknown) => void;
}) {
  const kindId = useId();
  const form = useMemo(
    () => createAddChannel({ api, target, choices, onAdded, onFailure }),
    [api, target, choices, onAdded, onFailure],
  );
  const { connector, title, fields, values, errors } = useControllerSnapshot(form);
  if (!connector) return null;
  return (
    <div
      data-add-channel=""
      className="mt-3 flex flex-col gap-2 rounded-md border border-border p-3"
    >
      <label htmlFor={kindId} className="text-xs text-muted-foreground">
        {strings.channelKind}
      </label>
      <select
        id={kindId}
        className={fieldSelect}
        value={connector.kind}
        onChange={(event) => form.chooseKind(event.target.value)}
      >
        {choices.map((c) => (
          <option key={c.kind} value={c.kind}>
            {c.title}
          </option>
        ))}
      </select>
      {connector.connect === "oauth" ? (
        <div>
          <Button variant="primary" data-connect={connector.kind} onClick={form.connect}>
            {fill(strings.connectChannel, { title: connector.title })}
          </Button>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            form.submit();
          }}
          className="flex flex-col gap-2"
        >
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {strings.channelName}
            <input
              className={fieldInput}
              value={title}
              maxLength={100}
              placeholder={connector.title}
              onChange={(event) => form.setTitle(event.target.value)}
            />
          </label>
          {fields.map((field) => (
            <FieldInput
              key={`${connector.kind}:${field.name}`}
              field={field}
              value={values[field.name]}
              error={errors[field.name]}
              strings={strings}
              onChange={(value) => form.setValue(field.name, value)}
            />
          ))}
          <div>
            <Button type="submit" variant="primary">
              {strings.addChannel}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** One generated input with its label, description and error. */
function FieldInput({
  field,
  value,
  error,
  strings,
  placeholder,
  onChange,
}: {
  field: ChannelField;
  value: string | boolean | undefined;
  error: "required" | "invalid" | undefined;
  strings: ShellStrings;
  placeholder?: string;
  onChange: (value: string | boolean) => void;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const described = error ? errorId : field.description ? `${id}-help` : undefined;
  const label = `${field.label}${field.required ? " *" : ""}`;
  if (field.input === "checkbox") {
    return (
      <label className="flex items-center gap-2 text-sm text-foreground" data-field={field.name}>
        <input
          type="checkbox"
          className={fieldCheckbox}
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
    );
  }
  return (
    <div className="flex flex-col gap-1" data-field={field.name}>
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      {field.input === "select" ? (
        <select
          id={id}
          className={fieldSelect}
          value={typeof value === "string" ? value : ""}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={described}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="" />
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={field.input}
          className={fieldInput}
          value={typeof value === "string" ? value : ""}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={described}
          {...(placeholder ? { placeholder } : {})}
          {...(field.integer ? { step: 1 } : {})}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {field.description && !error ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {field.description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} data-field-error={error} className="text-xs text-destructive">
          {error === "required" ? strings.fieldRequired : strings.fieldInvalid}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The "Watching" list: each watched card by its title here (else `watchingCardGone`), marked
 * "and subtree" and "No access" (`inaccessible`), with Stop watching, after which focus goes to
 * the list's heading (the row is gone).
 */
function Watching({ shell, api }: { shell: ShellContext; api: NotificationsApi }) {
  const { strings } = shell.config;
  const watching = useMemo(() => createWatchingController(shell, api), [shell, api]);
  useControllerStart(watching);
  const rows = useControllerSnapshot(watching);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section aria-label={strings.watchingHeading} data-section="watching">
      <h3
        ref={heading}
        tabIndex={-1}
        className="text-sm font-semibold text-foreground focus:outline-none"
      >
        {strings.watchingHeading}
      </h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{strings.watchingEmpty}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {rows.map((row) => (
            <li
              key={row.id}
              aria-label={row.title}
              data-watch={row.cardId}
              data-watch-subtree={row.subtree ? "" : undefined}
              data-watch-inaccessible={row.inaccessible ? "" : undefined}
              className="flex items-center gap-2 py-1"
            >
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                {row.title}
                {row.subtree ? (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {strings.watchingSubtree}
                  </span>
                ) : null}
                {row.inaccessible ? (
                  <span className="ml-2 text-xs text-destructive">
                    {strings.watchingInaccessible}
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                data-watch-stop=""
                className={toastAction}
                onClick={() =>
                  void watching.stopWatching(row.cardId).then(() => heading.current?.focus())
                }
              >
                {strings.unwatch}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
