/**
 * The Notifications settings sheet (spec 05-shell §5, decision 126), opened by
 * `ui.notifications.open` and `#/settings/channels`, as the React shell's: the user's channels;
 * the workspace's channels for an owner of the root, or below L4 (no roles) while the backend
 * lists them; the preferences matrix (`data-pref-kind` × `data-pref-channel`), the digest and
 * quiet hours (`data-save-preferences`); the cards the user watches; push on this device
 * (`data-push-enable`). Everything is read when it opens; the status line
 * (`data-settings-status`) and failures show in it. State: notifications.ts.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Match, Show, Switch } from "solid-js";
import type { NotificationsApi } from "@/core/browser/services";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { browserZone, type QuietChange, useNotificationSettings } from "./notifications";
import type { SolidShell } from "./shell";
import { ChannelSection } from "./ChannelSection";
import { ModalDialog } from "./ModalDialog";
import { WatchingList } from "./WatchingList";

const DIGESTS = ["instant", "hourly", "daily"] as const;

export function NotificationSettings(props: {
  shell: SolidShell;
  api: NotificationsApi;
  seenKinds?: readonly string[] | undefined;
  onClose: () => void;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const settings = useNotificationSettings(shell, props.api, () => props.seenKinds ?? []);
  const titleId = createUniqueId();
  const zone = browserZone();
  const close = () => {
    props.onClose();
  };
  const setStatus = (text: string) => {
    settings.status = text;
  };
  const setDigest = (event: Event) => {
    const digest = DIGESTS.find((d) => d === inputValue(event));
    if (digest) settings.setDigest(digest);
  };
  const quiet = (key: keyof QuietChange) => (event: Event) => {
    settings.setQuiet({ [key]: inputValue(event) });
  };
  return (
    <ModalDialog
      labelledBy={titleId}
      panelClass="flex max-h-[85vh] !max-w-2xl flex-col gap-4 overflow-hidden"
      onDismiss={close}
    >
      <h2 id={titleId} class="text-lg font-semibold text-foreground">
        {strings.notificationSettingsTitle}
      </h2>
      <div data-sheet="notifications" class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
        <Show when={settings.failure}>
          <p role="alert" class="text-sm text-destructive">
            {settings.failure}
          </p>
        </Show>
        <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
          {settings.status}
        </p>
        <ChannelSection
          api={props.api}
          target="user"
          connectors={settings.connectors}
          strings={strings}
          heading={strings.channelsHeading}
          empty={strings.channelsEmpty}
          onList={settings.setChannels}
          onStatus={setStatus}
          onFailure={settings.fail}
        />
        <Show when={settings.rootRole === undefined || settings.rootRole === "owner"}>
          <ChannelSection
            api={props.api}
            target="workspace"
            connectors={settings.connectors}
            strings={strings}
            heading={strings.workspaceChannelsHeading}
            hint={strings.workspaceChannelsHint}
            empty={strings.workspaceChannelsEmpty}
            optional={settings.rootRole === undefined}
            onStatus={setStatus}
            onFailure={settings.fail}
          />
        </Show>
        <section aria-label={strings.preferencesHeading} data-section="preferences">
          <h3 class="text-sm font-semibold text-foreground">{strings.preferencesHeading}</h3>
          <div class="mt-2 overflow-x-auto">
            <table class="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th />
                  <For each={settings.columns}>
                    {(column) => (
                      <th scope="col" class="px-2 py-1 text-xs font-medium text-muted-foreground">
                        {column.title}
                      </th>
                    )}
                  </For>
                </tr>
              </thead>
              <tbody>
                <For each={settings.kinds}>
                  {(kind) => (
                    <tr data-pref-kind={kind}>
                      <th scope="row" class="py-1 pr-2 text-left font-normal text-foreground">
                        {settings.kindText(kind)}
                      </th>
                      <For each={settings.columns}>
                        {(column) => (
                          <td class="px-2 py-1 text-center">
                            <input
                              type="checkbox"
                              class={fieldCheckbox}
                              data-pref-channel={column.id}
                              aria-label={`${settings.kindText(kind)} · ${column.title}`}
                              checked={settings.checked(kind, column.id)}
                              on:change={(event) => {
                                settings.setChecked(kind, column.id, inputChecked(event));
                              }}
                            />
                          </td>
                        )}
                      </For>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
          <div class="mt-3 flex flex-wrap items-end gap-3">
            <label class="flex flex-col gap-1 text-xs text-muted-foreground">
              {strings.digestLabel}
              <select class={fieldSelect} value={settings.prefs.digest} on:change={setDigest}>
                <For each={DIGESTS}>
                  {(digest) => (
                    <option value={digest} selected={settings.prefs.digest === digest}>
                      {strings.digestOptions[digest]}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <fieldset class="flex items-end gap-2">
              <legend class="text-xs text-muted-foreground">{strings.quietHours}</legend>
              <label class="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietFrom}
                <input
                  type="time"
                  class={fieldInput}
                  value={settings.prefs.quietHours?.start ?? ""}
                  on:input={quiet("start")}
                />
              </label>
              <label class="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietTo}
                <input
                  type="time"
                  class={fieldInput}
                  value={settings.prefs.quietHours?.end ?? ""}
                  on:input={quiet("end")}
                />
              </label>
              <label class="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietZone}
                <input
                  class={cn(fieldInput, "w-40")}
                  value={settings.prefs.quietHours?.tz ?? ""}
                  placeholder={zone}
                  on:input={quiet("tz")}
                />
              </label>
            </fieldset>
            <button
              type="button"
              class={textButton("primary")}
              data-save-preferences=""
              on:click={() => {
                settings.savePrefs();
              }}
            >
              {strings.savePreferences}
            </button>
          </div>
        </section>
        <WatchingList shell={shell} api={props.api} />
        <section aria-label={strings.pushHeading} data-section="push">
          <h3 class="text-sm font-semibold text-foreground">{strings.pushHeading}</h3>
          <div class="mt-2 flex items-center gap-3 text-sm">
            <Switch>
              <Match when={settings.push === "unavailable"}>
                <span class="text-muted-foreground">{strings.pushUnavailable}</span>
              </Match>
              <Match when={settings.push === "denied"}>
                <span class="text-muted-foreground">{strings.pushDenied}</span>
              </Match>
              <Match when={settings.push === "on"}>
                <span class="text-foreground">{strings.pushOn}</span>
                <button
                  type="button"
                  class={textButton()}
                  on:click={() => {
                    settings.disablePush();
                  }}
                >
                  {strings.pushDisable}
                </button>
              </Match>
              <Match when={settings.push === "off"}>
                <button
                  type="button"
                  class={textButton("primary")}
                  data-push-enable=""
                  on:click={() => {
                    settings.enablePush();
                  }}
                >
                  {strings.pushEnable}
                </button>
              </Match>
            </Switch>
          </div>
        </section>
      </div>
      <div class="flex justify-end">
        <button type="button" class={textButton()} on:click={close}>
          {strings.close}
        </button>
      </div>
    </ModalDialog>
  );
}
