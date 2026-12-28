/**
 * The Notifications settings sheet (spec 05-shell §5, decision 126;
 * notificationSettingsController.ts): the user's channels; the workspace's for an owner of the
 * root, or below L4 (no roles) while the backend lists them; the preferences; the watched cards;
 * push on this device.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createUniqueId, For, type JSX, Match, Show, Switch, untrack } from "solid-js";
import type { NotificationsApi } from "@/core/browser/services";
import { preferenceKinds, preferenceOf } from "@/core/notifications";
import { useControllerSnapshot, useControllerStart } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { kindLabel } from "@/shell-common/notifications";
import {
  createNotificationSettingsController,
  DIGESTS,
  type QuietChange,
} from "@/shell-common/notificationSettingsController";
import type { SolidShell } from "./shell";
import { ChannelSection } from "./ChannelSection";
import { ModalDialog } from "./ModalDialog";
import { WatchingList } from "./WatchingList";

export function NotificationSettings(props: {
  shell: SolidShell;
  api: NotificationsApi;
  seenKinds?: readonly string[] | undefined;
  onClose: () => void;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const settings = createNotificationSettingsController(
    shell.context,
    untrack(() => props.api),
  );
  useControllerStart(settings);
  const view = useControllerSnapshot(settings);
  const kinds = createMemo(() => preferenceKinds(view().prefs, props.seenKinds ?? []));
  const titleId = createUniqueId();
  const close = () => {
    props.onClose();
  };
  const setDigest = (event: Event) => {
    settings.setDigest(inputValue(event));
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
        <Show when={view().failure}>
          <p role="alert" class="text-sm text-destructive">
            {view().failure}
          </p>
        </Show>
        <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
          {view().status}
        </p>
        <ChannelSection
          api={props.api}
          target="user"
          connectors={settings.connectors}
          strings={strings}
          heading={strings.channelsHeading}
          empty={strings.channelsEmpty}
          onList={settings.setChannels}
          onStatus={settings.setStatus}
          onFailure={settings.fail}
        />
        <Show when={view().rootRole === undefined || view().rootRole === "owner"}>
          <ChannelSection
            api={props.api}
            target="workspace"
            connectors={settings.connectors}
            strings={strings}
            heading={strings.workspaceChannelsHeading}
            hint={strings.workspaceChannelsHint}
            empty={strings.workspaceChannelsEmpty}
            optional={view().rootRole === undefined}
            onStatus={settings.setStatus}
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
                  <For each={view().columns}>
                    {(column) => (
                      <th scope="col" class="px-2 py-1 text-xs font-medium text-muted-foreground">
                        {column.title}
                      </th>
                    )}
                  </For>
                </tr>
              </thead>
              <tbody>
                <For each={kinds()}>
                  {(kind) => (
                    <tr data-pref-kind={kind}>
                      <th scope="row" class="py-1 pr-2 text-left font-normal text-foreground">
                        {kindLabel(strings, kind)}
                      </th>
                      <For each={view().columns}>
                        {(column) => (
                          <td class="px-2 py-1 text-center">
                            <input
                              type="checkbox"
                              class={fieldCheckbox}
                              data-pref-channel={column.id}
                              aria-label={`${kindLabel(strings, kind)} · ${column.title}`}
                              checked={preferenceOf(view().prefs, kind, column.id) === "on"}
                              on:change={(event) => {
                                settings.setPreference(kind, column.id, inputChecked(event));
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
              <select class={fieldSelect} value={view().prefs.digest} on:change={setDigest}>
                <For each={DIGESTS}>
                  {(digest) => (
                    <option value={digest} selected={view().prefs.digest === digest}>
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
                  value={view().prefs.quietHours?.start ?? ""}
                  on:input={quiet("start")}
                />
              </label>
              <label class="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietTo}
                <input
                  type="time"
                  class={fieldInput}
                  value={view().prefs.quietHours?.end ?? ""}
                  on:input={quiet("end")}
                />
              </label>
              <label class="flex flex-col gap-1 text-xs text-muted-foreground">
                {strings.quietZone}
                <input
                  class={cn(fieldInput, "w-40")}
                  value={view().prefs.quietHours?.tz ?? ""}
                  placeholder={settings.zone}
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
              <Match when={view().push === "unavailable"}>
                <span class="text-muted-foreground">{strings.pushUnavailable}</span>
              </Match>
              <Match when={view().push === "denied"}>
                <span class="text-muted-foreground">{strings.pushDenied}</span>
              </Match>
              <Match when={view().push === "on"}>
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
              <Match when={view().push === "off"}>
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
