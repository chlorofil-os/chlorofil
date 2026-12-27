import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { messageOf, ROOT_ID, selectRole } from "@/core";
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
import { Button, Modal } from "@/components/ui";
import { useUiCall, useWatches, useWorkspace, useWorkspaceTree } from "@/bindings/react";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect, toastAction } from "@/shell-common/classes";
import {
  addableConnectors,
  channelConfig,
  channelEditErrors,
  channelEditFields,
  channelErrors,
  channelsRefused,
  type ChannelField,
  channelFields,
  type ChannelFormValues,
  channelValues,
  kindLabel,
  preferenceChannels,
  preferencesToSave,
  quietHoursDraft,
} from "@/shell-common/notifications";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { WATCH_TOOL, watchRows } from "@/shell-common/watches";

/** Whether this browser has a push subscription: unknown until asked. */
type PushState = "unknown" | "on" | "off" | "denied" | "unavailable";

/**
 * The Notifications settings: the user's channels (each with Edit, Send test and Remove; Add from
 * the backend's connectors with a form generated from `configSchema`, validated before it is
 * sent, or Connect for an OAuth connector, which leaves for the backend's flow and returns to
 * `#/settings/channels`); the workspace's channels the same way (target `workspace`, plan
 * decision 126), for an owner of the root, or below L4 (no roles) while the backend lists them;
 * the preferences matrix (kind × channel), the digest and quiet hours, push on this device (the
 * permission prompt only on the button), and the cards the user watches (read again on open; Stop
 * watching per row through `workspace.watch`). Every request goes to the adapter's notifications
 * API; failures show in the dialog.
 */
export function NotificationSettings({
  open,
  api,
  seenKinds,
  strings,
  onClose,
}: {
  open: boolean;
  api: NotificationsApi;
  /** Kinds the inbox holds, as extra matrix rows. */
  seenKinds: readonly string[];
  strings: ShellStrings;
  onClose: () => void;
}) {
  const titleId = useId();
  const connectors = api.connectors();
  const rootRole = useWorkspace((state) => selectRole(state, ROOT_ID));
  const [channels, setChannels] = useState<readonly Channel[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFERENCES);
  const [status, setStatus] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [push, setPush] = useState<PushState>("unknown");
  const vapid = api.vapidPublicKey();

  const fail = (error: unknown) =>
    setFailure(fill(strings.settingsFailed, { message: messageOf(error) }));

  useEffect(() => {
    if (!open) return;
    setStatus("");
    setFailure(null);
    void api.watches.refresh();
    api.preferences().then(setPrefs, fail);
    if (!vapid || !pushSupported()) setPush("unavailable");
    else void pushEndpoint().then((endpoint) => setPush(endpoint ? "on" : "off"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, [open, api]);

  const columns = preferenceChannels(strings, connectors, channels);
  const kinds = preferenceKinds(prefs, seenKinds);

  const enablePush = async () => {
    if (!vapid) return;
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
  };
  const disablePush = async () => {
    try {
      const endpoint = await unsubscribePush();
      if (endpoint) await api.removePushSubscription(endpoint);
      setPush("off");
    } catch (error) {
      fail(error);
    }
  };
  const savePrefs = () =>
    api.setPreferences(preferencesToSave(prefs, browserZone())).then((saved) => {
      setPrefs(saved);
      setStatus(strings.preferencesSaved);
    }, fail);

  return (
    <Modal
      open={open}
      onDismiss={onClose}
      labelledBy={titleId}
      className="flex max-h-[85vh] !max-w-2xl flex-col gap-4 overflow-hidden"
    >
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {strings.notificationSettingsTitle}
      </h2>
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
          open={open}
          api={api}
          target="user"
          connectors={connectors}
          strings={strings}
          heading={strings.channelsHeading}
          empty={strings.channelsEmpty}
          onList={setChannels}
          onStatus={setStatus}
          onFailure={fail}
        />

        {rootRole === undefined || rootRole === "owner" ? (
          <ChannelSection
            open={open}
            api={api}
            target="workspace"
            connectors={connectors}
            strings={strings}
            heading={strings.workspaceChannelsHeading}
            hint={strings.workspaceChannelsHint}
            empty={strings.workspaceChannelsEmpty}
            optional={rootRole === undefined}
            onStatus={setStatus}
            onFailure={fail}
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
                      {kind === ANY_KIND
                        ? (strings.notificationKinds[ANY_KIND] ?? kind)
                        : kindLabel(strings, kind)}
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
                            setPrefs(
                              withPreference(
                                prefs,
                                kind,
                                c.id,
                                event.target.checked ? "on" : "off",
                              ),
                            )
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
                onChange={(event) =>
                  setPrefs({
                    ...prefs,
                    digest: event.target.value as NotificationPreferences["digest"],
                  })
                }
              >
                {(["instant", "hourly", "daily"] as const).map((d) => (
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
                  onChange={(event) => setPrefs(quiet(prefs, { start: event.target.value }))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietTo}
                <input
                  type="time"
                  className={fieldInput}
                  value={prefs.quietHours?.end ?? ""}
                  onChange={(event) => setPrefs(quiet(prefs, { end: event.target.value }))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietZone}
                <input
                  className={cn(fieldInput, "w-40")}
                  value={prefs.quietHours?.tz ?? ""}
                  placeholder={Intl.DateTimeFormat().resolvedOptions().timeZone}
                  onChange={(event) => setPrefs(quiet(prefs, { tz: event.target.value }))}
                />
              </label>
            </fieldset>
            <Button variant="primary" data-save-preferences="" onClick={() => void savePrefs()}>
              {strings.savePreferences}
            </Button>
          </div>
        </section>

        <Watching strings={strings} />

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
                <Button onClick={() => void disablePush()}>{strings.pushDisable}</Button>
              </>
            ) : push === "off" ? (
              <Button variant="primary" data-push-enable="" onClick={() => void enablePush()}>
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

/** The browser's time zone, quiet hours' default. */
const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The draft with its quiet hours changed (shell-common `quietHoursDraft`). */
function quiet(
  prefs: NotificationPreferences,
  change: Partial<NonNullable<NotificationPreferences["quietHours"]>>,
): NotificationPreferences {
  return quietHoursDraft(prefs, change, browserZone());
}

/**
 * One list of channels of `target` (read on open): each row with Edit (title, on / off, and a
 * form connector's config, secrets left empty kept), Send test and Remove, then Add. `optional`:
 * a list refused for access (403, 404, 501) hides the section instead of reporting a failure.
 */
function ChannelSection({
  open,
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
  open: boolean;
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
  const [channels, setChannels] = useState<readonly Channel[]>([]);
  const [hidden, setHidden] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const choices = useMemo(() => addableConnectors(connectors, target), [connectors, target]);
  const reload = () =>
    api.channels(target).then(
      (list) => {
        setChannels(list);
        onList?.(list);
      },
      (error: unknown) => {
        if (optional && channelsRefused(error)) setHidden(true);
        else onFailure(error);
      },
    );

  useEffect(() => {
    if (!open) return;
    setHidden(false);
    setEditing(null);
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, [open, api, target]);

  if (hidden) return null;
  const section = target === "user" ? "channels" : "workspace-channels";
  return (
    <section aria-label={heading} data-section={section}>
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
                  onClick={() => setEditing(editing === channel.id ? null : channel.id)}
                >
                  {strings.editChannel}
                </button>
                <button
                  type="button"
                  className={toastAction}
                  onClick={() =>
                    void api
                      .testChannel(target, channel.id)
                      .then(
                        () => onStatus(fill(strings.testSent, { title: channel.title })),
                        onFailure,
                      )
                  }
                >
                  {strings.testChannel}
                </button>
                <button
                  type="button"
                  className={toastAction}
                  onClick={() => void api.removeChannel(target, channel.id).then(reload, onFailure)}
                >
                  {strings.removeChannel}
                </button>
              </div>
              {editing === channel.id ? (
                <EditChannel
                  api={api}
                  target={target}
                  channel={channel}
                  connector={connectors.find((c) => c.kind === channel.kind)}
                  strings={strings}
                  onDone={(saved) => {
                    setEditing(null);
                    if (!saved) return;
                    onStatus(fill(strings.channelSaved, { title: saved.title }));
                    void reload();
                  }}
                  onFailure={onFailure}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {choices.length > 0 ? (
        <AddChannel
          api={api}
          target={target}
          choices={choices}
          strings={strings}
          onAdded={() => void reload()}
          onFailure={onFailure}
        />
      ) : null}
    </section>
  );
}

/**
 * A channel's edit form: its title, Deliver to this channel (`enabled`) and, for a `form`
 * connector, its config fields filled from the listed config; a secret field shows empty
 * (`secretKept`) and is sent only when typed. Save sends `PATCH` (validated first); Cancel closes.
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
  const form = connector?.connect === "form" ? connector : undefined;
  const fields = useMemo(() => (form ? channelEditFields(form) : []), [form]);
  const [values, setValues] = useState<ChannelFormValues>(() =>
    channelValues(fields, channel.config),
  );
  const [title, setTitle] = useState(channel.title);
  const [enabled, setEnabled] = useState(channel.enabled);
  const [tried, setTried] = useState(false);
  const secrets = new Set(form?.secretFields ?? []);
  const errors = form ? channelEditErrors(form, fields, values) : {};
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(errors).length > 0) return;
    void api
      .updateChannel(target, channel.id, {
        ...(title.trim() ? { title: title.trim() } : {}),
        enabled,
        ...(form ? { config: channelConfig(fields, values) } : {}),
      })
      .then(onDone, onFailure);
  };
  return (
    <form
      noValidate
      data-edit-channel={channel.id}
      onSubmit={submit}
      className="flex flex-col gap-2 rounded-md border border-border p-3"
    >
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {strings.channelName}
        <input
          className={fieldInput}
          value={title}
          maxLength={100}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          className={fieldCheckbox}
          data-channel-enabled=""
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        {strings.channelEnabled}
      </label>
      {fields.map((field) => (
        <FieldInput
          key={field.name}
          field={field}
          value={values[field.name]}
          error={tried ? errors[field.name] : undefined}
          strings={strings}
          {...(secrets.has(field.name) ? { placeholder: strings.secretKept } : {})}
          onChange={(value) => setValues({ ...values, [field.name]: value })}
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
 * Add a channel: the connector, then its generated form (a form connector, validated against
 * its `configSchema` before it is sent) or Connect (an OAuth connector: the browser goes to the
 * backend's `redirectUrl`).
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
  const [kind, setKind] = useState(choices[0]?.kind ?? "");
  const connector = choices.find((c) => c.kind === kind) ?? choices[0];
  const fields = useMemo(() => (connector ? channelFields(connector) : []), [connector]);
  const [values, setValues] = useState<ChannelFormValues>({});
  const [title, setTitle] = useState("");
  const [tried, setTried] = useState(false);
  if (!connector) return null;
  const errors = channelErrors(connector, fields, values);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(errors).length > 0) return;
    void api
      .addChannel(target, {
        kind: connector.kind,
        ...(title.trim() ? { title: title.trim() } : {}),
        config: channelConfig(fields, values),
      })
      .then(() => {
        setValues({});
        setTitle("");
        setTried(false);
        onAdded();
      }, onFailure);
  };
  const connect = () =>
    void api.connect(target, connector.kind, channelsReturnUrl()).then((url) => {
      location.assign(url);
    }, onFailure);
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
        onChange={(event) => {
          setKind(event.target.value);
          setValues({});
          setTried(false);
        }}
      >
        {choices.map((c) => (
          <option key={c.kind} value={c.kind}>
            {c.title}
          </option>
        ))}
      </select>
      {connector.connect === "oauth" ? (
        <div>
          <Button variant="primary" data-connect={connector.kind} onClick={connect}>
            {fill(strings.connectChannel, { title: connector.title })}
          </Button>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {strings.channelName}
            <input
              className={fieldInput}
              value={title}
              maxLength={100}
              placeholder={connector.title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          {fields.map((field) => (
            <FieldInput
              key={`${connector.kind}:${field.name}`}
              field={field}
              value={values[field.name]}
              error={tried ? errors[field.name] : undefined}
              strings={strings}
              onChange={(value) => setValues({ ...values, [field.name]: value })}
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
function Watching({ strings }: { strings: ShellStrings }) {
  const watches = useWatches();
  const tree = useWorkspaceTree();
  const call = useUiCall();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = watchRows(watches, tree, strings);
  const stop = async (cardId: string) => {
    await call(WATCH_TOOL, { cardId, watching: false });
    heading.current?.focus();
  };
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
                onClick={() => void stop(row.cardId)}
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
